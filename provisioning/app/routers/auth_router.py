# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Registration and login endpoints."""
import hmac

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel

from app import db
from app.auth import hash_password, verify_password, create_token
from app.config import ADMIN_PASSWORD

router = APIRouter(prefix="/api", tags=["auth"])


class RegisterRequest(BaseModel):
    username: str
    password: str


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    token: str
    username: str
    role: str


@router.post("/register", response_model=TokenResponse)
def register(req: RegisterRequest):
    if not req.username or not req.password:
        raise HTTPException(status_code=400, detail="Username and password required")
    if len(req.username) < 2 or len(req.username) > 30:
        raise HTTPException(status_code=400, detail="Username must be 2-30 characters")
    # "admin" belongs to the administrator password login below; if a user could register it first,
    # the administrator's first login would turn that account into an administrator account.
    if req.username.strip().lower() == "admin":
        raise HTTPException(status_code=400, detail="This username is reserved")
    if db.get_user(req.username):
        raise HTTPException(status_code=409, detail="Username already exists")

    hashed = hash_password(req.password)
    db.create_user(req.username, hashed, role="user")
    token = create_token(req.username, "user")
    return TokenResponse(token=token, username=req.username, role="user")


@router.post("/login", response_model=TokenResponse)
def login(req: LoginRequest):
    # Admin login with the master password. Disabled when no ADMIN_PASSWORD is configured.
    if (
        ADMIN_PASSWORD
        and req.username == "admin"
        and hmac.compare_digest(req.password.encode(), ADMIN_PASSWORD.encode())
    ):
        # Make sure the stored admin record is the administrator's: role admin and the master password
        existing = db.get_user("admin")
        if not existing:
            db.create_user("admin", hash_password(ADMIN_PASSWORD), role="admin")
        elif existing.get("role") != "admin" or not verify_password(ADMIN_PASSWORD, existing["password_hash"]):
            db.update_user("admin", {"role": "admin", "password_hash": hash_password(ADMIN_PASSWORD)})
        token = create_token("admin", "admin")
        return TokenResponse(token=token, username="admin", role="admin")

    user = db.get_user(req.username)
    if not user or not verify_password(req.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    token = create_token(user["username"], user.get("role", "user"))
    return TokenResponse(token=token, username=user["username"], role=user.get("role", "user"))
