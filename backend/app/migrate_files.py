"""Move uploaded files to the storage backend set in STORAGE_BACKEND (default target: minio).

    python -m app.migrate_files            (move)
    python -m app.migrate_files --dry-run  (only report)

Files in the database are moved from anywhere. Files that are still on a developer's disk ('local') can only be
moved from THAT machine – run this on every machine that has uploaded files, with UPLOAD_DIR pointing at its
storage folder. Files whose bytes are not found are listed. Safe to run repeatedly; old MinIO / disk copies are
not deleted.
"""
import argparse

from sqlalchemy import select

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.models import StoredFile
from app.services.errors import ServiceError
from app.services.files import move_file


def main() -> None:
    parser = argparse.ArgumentParser(description='Move uploaded files to the configured storage backend.')
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()
    target = get_settings().storage_backend

    moved = missing = 0
    with SessionLocal() as db:
        for stored in db.scalars(select(StoredFile).where(StoredFile.backend != target)).all():
            try:
                if not args.dry_run:
                    move_file(db, stored, target)
                    db.commit()
            except ServiceError as exc:
                db.rollback()
                missing += 1
                print(f'  cannot move ({exc}): {stored.id}  {stored.original_name}  [{stored.backend}, uploaded by {stored.uploaded_by}]')
                continue
            moved += 1
            print(f'  {"would move" if args.dry_run else "moved"} to {target}: {stored.id}  {stored.original_name}')
    print(f'Done: {moved} file(s) {"found" if args.dry_run else "moved"}, {missing} could not be moved from this machine.')


if __name__ == '__main__':
    main()
