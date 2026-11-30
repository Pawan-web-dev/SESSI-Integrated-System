"""Saving and reading uploaded files (registration documents).

Where the bytes live is decided by STORAGE_BACKEND:
  minio     – in a MinIO bucket (S3-compatible object storage). Every server / developer that points at the same
              MinIO sees the same files; the database only keeps the description (name, type, size, object key).
  database  – in the `stored_file_blobs` table of the shared database.
  local     – on this machine's disk under UPLOAD_DIR. Only for one server that shares nothing with anyone.
Each file remembers its own backend, so old and new files keep working side by side, and
`python -m app.migrate_files` can move files from one backend to another.

Files get a random id, never the name the user gave. Only PDF, JPG and PNG are accepted, and the type is
checked from the file's first bytes, not only from its name.
"""
import io
import uuid
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.base import utcnow
from app.models import StoredFile, StoredFileBlob
from app.services.errors import ServiceError

MINIO, DATABASE, LOCAL = 'minio', 'database', 'local'

# first bytes of each accepted type -> (content type, extension)
_SIGNATURES = [
    (b'%PDF-', 'application/pdf', '.pdf'),
    (b'\x89PNG\r\n\x1a\n', 'image/png', '.png'),
    (b'\xff\xd8\xff', 'image/jpeg', '.jpg'),
]


def upload_root() -> Path:
    return Path(get_settings().upload_dir).resolve()


def _detect(head: bytes) -> tuple[str, str] | None:
    for magic, content_type, ext in _SIGNATURES:
        if head.startswith(magic):
            return content_type, ext
    return None


def _clean_name(name: str | None) -> str:
    base = Path((name or 'document').replace('\\', '/')).name.strip() or 'document'
    return base[:200]


# ---------------------------------------------------------------- MinIO
@lru_cache
def _minio():
    """One MinIO client for the whole process; creates the bucket the first time."""
    from minio import Minio  # imported here so 'database' / 'local' setups never need the package
    s = get_settings()
    client = Minio(s.minio_endpoint, access_key=s.minio_access_key, secret_key=s.minio_secret_key, secure=s.minio_secure)
    if not client.bucket_exists(s.minio_bucket):  # the bucket stays private: files are only served through this API
        client.make_bucket(s.minio_bucket)
    return client


def _minio_put(key: str, data: bytes, content_type: str) -> None:
    try:
        _minio().put_object(get_settings().minio_bucket, key, io.BytesIO(data), len(data), content_type=content_type)
    except Exception as exc:  # noqa: BLE001 – connection, credentials, bucket…
        raise ServiceError('File storage is not available right now. Please try again in a moment.', 503) from exc


def _minio_get(key: str) -> bytes:
    resp = None
    try:
        resp = _minio().get_object(get_settings().minio_bucket, key)
        return resp.read()
    except Exception as exc:  # noqa: BLE001
        code = getattr(exc, 'code', '')
        if code in ('NoSuchKey', 'NoSuchBucket'):
            raise ServiceError('The file could not be found.', 404) from exc
        raise ServiceError('File storage is not available right now. Please try again in a moment.', 503) from exc
    finally:
        if resp is not None:
            resp.close()
            resp.release_conn()


# ---------------------------------------------------------------- save
def _object_key(folder: str, file_id: str, ext: str) -> str:
    return (Path(folder) / utcnow().strftime('%Y/%m') / f'{file_id}{ext}').as_posix()


def _write(db: Session, backend: str, stored: StoredFile, data: bytes, key: str) -> None:
    """Put the bytes of `stored` into `backend` and point the record at them."""
    if backend == MINIO:
        _minio_put(key, data, stored.content_type)
        stored.storage_path = key
    elif backend == LOCAL:
        target = upload_root() / key
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        stored.storage_path = key
    else:
        db.add(StoredFileBlob(file_id=stored.id, data=data))
        stored.storage_path = ''
    stored.backend = backend


def save_file(db: Session, data: bytes, original_name: str | None, uploaded_by: str, folder: str) -> StoredFile:
    """Check and store one file. `folder` is the first part of the object key (e.g. 'registration')."""
    settings = get_settings()
    limit = settings.max_upload_mb * 1024 * 1024
    if not data:
        raise ServiceError('The file is empty.')
    if len(data) > limit:
        raise ServiceError(f'The file is larger than {settings.max_upload_mb} MB.')
    kind = _detect(data[:16])
    if not kind:
        raise ServiceError('Upload a PDF, JPG or PNG file.')
    content_type, ext = kind

    file_id = str(uuid.uuid4())
    stored = StoredFile(id=file_id, original_name=_clean_name(original_name), content_type=content_type,
                        size=len(data), backend=settings.storage_backend, storage_path='', uploaded_by=uploaded_by)
    _write(db, settings.storage_backend, stored, data, _object_key(folder, file_id, ext))
    db.add(stored)
    return stored


def move_file(db: Session, stored: StoredFile, target: str) -> None:
    """Copy a file's bytes to another backend, repoint the record, then remove the old copy (used by migrate_files)."""
    if stored.backend == target:
        return
    data = read_file(db, stored)
    old_backend, old_key = stored.backend, stored.storage_path
    ext = Path(old_key).suffix or next(e for _, c, e in _SIGNATURES if c == stored.content_type)
    _write(db, target, stored, data, _object_key('registration', stored.id, ext))
    db.flush()
    if old_backend == DATABASE:
        blob = db.get(StoredFileBlob, stored.id)
        if blob and target != DATABASE:
            db.delete(blob)
    # old MinIO / local copies are left in place on purpose: deleting is a separate, deliberate clean-up


# ---------------------------------------------------------------- read
def local_path(stored: StoredFile) -> Path:
    """Absolute path of a 'local' file; refuses anything that points outside UPLOAD_DIR."""
    root = upload_root()
    path = (root / stored.storage_path).resolve()
    if root not in path.parents or not path.is_file():
        raise ServiceError('The file could not be found.', 404)
    return path


def read_file(db: Session, stored: StoredFile) -> bytes:
    """The bytes of a stored file, wherever they live."""
    if stored.backend == MINIO:
        return _minio_get(stored.storage_path)
    if stored.backend == DATABASE:
        blob = db.get(StoredFileBlob, stored.id)
        if not blob:
            raise ServiceError('The file could not be found.', 404)
        return blob.data
    return local_path(stored).read_bytes()


def file_response(db: Session, stored: StoredFile, download_name: str | None = None) -> Response:
    """The file as an HTTP response that the browser opens inline (PDF / image)."""
    name = download_name or stored.original_name
    if stored.backend == LOCAL:
        return FileResponse(local_path(stored), media_type=stored.content_type, filename=name, content_disposition_type='inline')
    return Response(read_file(db, stored), media_type=stored.content_type, headers={
        'Content-Disposition': f"inline; filename*=UTF-8''{quote(name, safe='')}",
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=300'})
