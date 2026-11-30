"""Files people upload (registration documents). This table describes the file; where the bytes live depends on `backend`."""
from sqlalchemy import ForeignKey, Integer, LargeBinary, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin


class StoredFile(TimestampMixin, Base):
    __tablename__ = 'stored_files'

    # random id – never the name the user gave the file
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    original_name: Mapped[str] = mapped_column(String(200))
    content_type: Mapped[str] = mapped_column(String(60))
    size: Mapped[int] = mapped_column(Integer)
    # 'database': bytes are in stored_file_blobs (shared by every server / developer using this database)
    # 'local'   : bytes are on the disk of ONE machine, under UPLOAD_DIR / storage_path
    backend: Mapped[str] = mapped_column(String(20), default='database', server_default='local')
    # path relative to UPLOAD_DIR ('local' only; empty for 'database')
    storage_path: Mapped[str] = mapped_column(String(300), default='')
    # who uploaded it before having an account: the verified mobile number of the applicant
    uploaded_by: Mapped[str] = mapped_column(String(40), index=True)


class StoredFileBlob(Base):
    """The bytes of a file kept in the database. Separate table so listing files never loads the content."""
    __tablename__ = 'stored_file_blobs'

    file_id: Mapped[str] = mapped_column(String(36), ForeignKey('stored_files.id', ondelete='CASCADE'), primary_key=True)
    data: Mapped[bytes] = mapped_column(LargeBinary)
