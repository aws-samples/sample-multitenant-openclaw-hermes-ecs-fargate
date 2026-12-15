# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
# ============================================================
# KMS - one customer managed key for the data at rest of this stack
#   (EFS, DynamoDB, ECR, the Cognito client secret in SSM)
# The default key policy delegates access to IAM in this account.
# ============================================================

resource "aws_kms_key" "data" {
  description             = "${var.project_name} data at rest (EFS, DynamoDB, ECR, SSM)"
  enable_key_rotation     = true
  deletion_window_in_days = 7
  tags                    = { Name = "${var.project_name}-data" }
}

resource "aws_kms_alias" "data" {
  name          = "alias/${var.project_name}-data"
  target_key_id = aws_kms_key.data.key_id
}
