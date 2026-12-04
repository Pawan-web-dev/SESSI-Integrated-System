from fastapi import APIRouter

from app.api.v1.endpoints import admin, employer, partner, public, super_admin

api_router = APIRouter()
api_router.include_router(public.router)
api_router.include_router(employer.router)
api_router.include_router(admin.router)
api_router.include_router(super_admin.router)
api_router.include_router(partner.router)
api_router.include_router(partner.employees_router)
