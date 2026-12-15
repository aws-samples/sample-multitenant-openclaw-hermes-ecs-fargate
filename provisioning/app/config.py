# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
import os
import secrets

AWS_REGION = os.environ.get("AWS_REGION", "us-east-1")
DYNAMODB_SLOTS_TABLE = os.environ.get("DYNAMODB_SLOTS_TABLE", "openclaw-mt-slots")
DYNAMODB_USERS_TABLE = os.environ.get("DYNAMODB_USERS_TABLE", "openclaw-mt-users")
# No default: with an empty value the administrator password login is switched off.
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "")
CLOUDFRONT_DOMAIN = os.environ.get("CLOUDFRONT_DOMAIN", "localhost")
SLOT_COUNT = int(os.environ.get("SLOT_COUNT", "5"))
# Terraform injects a random value from SSM. Without one (for example a local run) a random
# per-process secret is used, so sessions end when the process restarts and no default can be guessed.
JWT_SECRET = os.environ.get("JWT_SECRET") or secrets.token_urlsafe(48)
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_HOURS = 24

# Cognito OIDC
COGNITO_USER_POOL_ID = os.environ.get("COGNITO_USER_POOL_ID", "")
COGNITO_CLIENT_ID = os.environ.get("COGNITO_CLIENT_ID", "")
COGNITO_CLIENT_SECRET = os.environ.get("COGNITO_CLIENT_SECRET", "")
COGNITO_DOMAIN = os.environ.get("COGNITO_DOMAIN", "")
OIDC_ENABLED = bool(COGNITO_CLIENT_ID)
