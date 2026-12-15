# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
# ============================================================
# Secrets of the provisioning service
# They are SecureString parameters encrypted with the customer managed key (kms.tf) and reach the
# container through the task definition "secrets" block, so the values are not in the task definition.
# The values are still in the Terraform state; keep the state bucket private (deploy-infra.sh does).
# ============================================================

resource "random_password" "jwt_secret" {
  length  = 48
  special = false
}

resource "aws_ssm_parameter" "admin_password" {
  name   = "/${var.project_name}/admin-password"
  type   = "SecureString"
  key_id = aws_kms_key.data.arn
  value  = var.admin_password
}

resource "aws_ssm_parameter" "jwt_secret" {
  name   = "/${var.project_name}/jwt-secret"
  type   = "SecureString"
  key_id = aws_kms_key.data.arn
  value  = random_password.jwt_secret.result
}

# The task execution role reads the three secrets when it starts the task.
resource "aws_iam_role_policy" "execution_secrets" {
  name = "provisioning-secrets"
  role = aws_iam_role.execution.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = ["ssm:GetParameters"]
        Resource = [
          aws_ssm_parameter.admin_password.arn,
          aws_ssm_parameter.jwt_secret.arn,
          aws_ssm_parameter.cognito_client_secret.arn,
        ]
      },
      {
        Effect   = "Allow"
        Action   = ["kms:Decrypt"]
        Resource = aws_kms_key.data.arn
        Condition = {
          StringEquals = { "kms:ViaService" = "ssm.${var.aws_region}.amazonaws.com" }
        }
      }
    ]
  })
}
