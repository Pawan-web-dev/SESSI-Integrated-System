"""Registration documents: upload checks, use in an application, viewing by ESSI and by the employer."""
from tests.conftest import API, PDF_BYTES, register_and_approve, registration_payload, upload


def _contact_token(client, n: int) -> str:
    return registration_payload(client, n)['contact_token']


def test_upload_checks(client):
    token = _contact_token(client, 1)
    assert upload(client, 'not-a-token', 'secp').status_code == 401
    assert upload(client, token, 'passport').json()['detail'] == 'Unknown document type.'
    assert upload(client, token, 'secp', b'MZ\x90\x00 not a pdf', 'virus.pdf').json()['detail'] == 'Upload a PDF, JPG or PNG file.'
    assert upload(client, token, 'secp', b'', 'empty.pdf').status_code == 400
    too_big = b'%PDF-' + b'0' * (5 * 1024 * 1024)
    assert 'larger than 5 MB' in upload(client, token, 'secp', too_big).json()['detail']
    ok = upload(client, token, 'secp', name='..\\..\\secp certificate.pdf')
    assert ok.status_code == 201 and ok.json()['file_name'] == 'secp certificate.pdf' and ok.json()['content_type'] == 'application/pdf'


def test_files_must_belong_to_the_applicant(client):
    other = registration_payload(client, 2)
    body = registration_payload(client, 3)
    body['documents']['secp'] = other['documents']['secp']  # someone else's upload
    r = client.post(f'{API}/registrations', json=body)
    assert r.status_code == 400 and r.json()['detail'] == 'Upload the SECP Certificate again.'


def test_admin_and_employer_can_open_documents(client, admin_headers):
    r = client.post(f'{API}/registrations', json=registration_payload(client, 4))
    app_id = next(a['id'] for a in client.get(f'{API}/admin/applications', headers=admin_headers).json()['items'])
    detail = client.get(f'{API}/admin/applications/{app_id}', headers=admin_headers).json()
    secp = next(d for d in detail['documents'] if d['doc_type'] == 'secp')
    assert secp['has_file'] and secp['label'] == 'SECP Certificate' and secp['size'] == len(PDF_BYTES)

    url = f'{API}/admin/applications/{app_id}/documents/{secp["id"]}'
    assert client.get(url).status_code == 401
    f = client.get(url, headers=admin_headers)
    assert f.status_code == 200 and f.content == PDF_BYTES and f.headers['content-type'] == 'application/pdf'
    assert f.headers['content-disposition'].startswith('inline')
    assert r.status_code == 201

    _, h = register_and_approve(client, admin_headers, 5)
    docs = {d['doc_type']: d for d in client.get(f'{API}/employer/documents', headers=h).json()}
    assert docs['ntn']['has_file'] and docs['ntn']['status'] == 'Verified' and docs['gas']['status'] == 'Not provided'
    own = client.get(f'{API}/employer/documents/{docs["ntn"]["id"]}/file', headers=h)
    assert own.status_code == 200 and own.content == PDF_BYTES
    # the first applicant's documents are not visible to this employer
    assert client.get(f'{API}/employer/documents/{secp["id"]}/file', headers=h).status_code == 404


def test_files_live_in_the_database_not_on_one_machines_disk(client, admin_headers):
    """Everyone sharing the database must see every upload: no bytes may depend on the uploader's disk."""
    import shutil
    from app.services.files import upload_root
    client.post(f'{API}/registrations', json=registration_payload(client, 6))
    shutil.rmtree(upload_root(), ignore_errors=True)  # a different machine has no upload folder
    app_id = next(a['id'] for a in client.get(f'{API}/admin/applications', headers=admin_headers).json()['items'])
    detail = client.get(f'{API}/admin/applications/{app_id}', headers=admin_headers).json()
    secp = next(d for d in detail['documents'] if d['doc_type'] == 'secp')
    f = client.get(f'{API}/admin/applications/{app_id}/documents/{secp["id"]}', headers=admin_headers)
    assert f.status_code == 200 and f.content == PDF_BYTES and f.headers['x-content-type-options'] == 'nosniff'


class FakeMinio:
    """Stands in for the MinIO server: a dict of bucket/key -> bytes."""
    class _Obj:
        def __init__(self, data): self._d = data
        def read(self): return self._d
        def close(self): pass
        def release_conn(self): pass

    def __init__(self): self.objects = {}

    def put_object(self, bucket, key, stream, length, content_type=None):
        self.objects[(bucket, key)] = stream.read()

    def get_object(self, bucket, key):
        if (bucket, key) not in self.objects:
            err = Exception('missing'); err.code = 'NoSuchKey'; raise err
        return self._Obj(self.objects[(bucket, key)])


def test_minio_backend_stores_and_serves_files(client, admin_headers, monkeypatch):
    from app.core.config import get_settings
    from app.services import files
    fake = FakeMinio()
    monkeypatch.setattr(files, '_minio', lambda: fake)
    monkeypatch.setattr(get_settings(), 'storage_backend', 'minio')

    client.post(f'{API}/registrations', json=registration_payload(client, 7))
    assert fake.objects and all(k[1].startswith('registration/') and k[1].endswith('.pdf') for k in fake.objects)
    assert all(v == PDF_BYTES for v in fake.objects.values())
    app_id = next(a['id'] for a in client.get(f'{API}/admin/applications', headers=admin_headers).json()['items'])
    detail = client.get(f'{API}/admin/applications/{app_id}', headers=admin_headers).json()
    secp = next(d for d in detail['documents'] if d['doc_type'] == 'secp')
    f = client.get(f'{API}/admin/applications/{app_id}/documents/{secp["id"]}', headers=admin_headers)
    assert f.status_code == 200 and f.content == PDF_BYTES

    fake.objects.clear()  # the object vanished from MinIO
    gone = client.get(f'{API}/admin/applications/{app_id}/documents/{secp["id"]}', headers=admin_headers)
    assert gone.status_code == 404


def test_move_files_between_backends(client, monkeypatch):
    from app.core.config import get_settings
    from app.db.session import SessionLocal
    from app.models import StoredFile, StoredFileBlob
    from app.services import files
    fake = FakeMinio()
    monkeypatch.setattr(files, '_minio', lambda: fake)
    monkeypatch.setattr(get_settings(), 'storage_backend', 'database')
    with SessionLocal() as db:
        stored = files.save_file(db, PDF_BYTES, 'a.pdf', '0300-0000000', 'registration')
        db.commit()
        assert stored.backend == 'database' and db.get(StoredFileBlob, stored.id)
        files.move_file(db, stored, 'minio')
        db.commit()
        row = db.get(StoredFile, stored.id)
        assert row.backend == 'minio' and row.storage_path.endswith('.pdf') and db.get(StoredFileBlob, stored.id) is None
        assert files.read_file(db, row) == PDF_BYTES
