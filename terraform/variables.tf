# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
variable "aws_region" {
  description = "AWS Region for deployment"
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Project name prefix for all resources"
  type        = string
  default     = "mt-openclaw-hermes-ecs"
}

variable "vpc_cidr" {
  description = "CIDR block for VPC"
  type        = string
  default     = "10.2.0.0/16"
}

variable "slot_count" {
  description = "Number of pre-provisioned OpenClaw instances (warm pool)"
  type        = number
  default     = 2
}

variable "openclaw_image" {
  description = "OpenClaw container image (multi-arch, must include linux/arm64). Pinned to the version this sample was tested with."
  type        = string
  default     = "ghcr.io/openclaw/openclaw:2026.4.21"
}

variable "openclaw_cpu" {
  description = "CPU units per OpenClaw task (1024 = 1 vCPU)"
  type        = number
  default     = 1024
}

variable "openclaw_memory" {
  description = "Memory in MB per OpenClaw task"
  type        = number
  default     = 2048
}

variable "admin_password" {
  description = "Admin password for Provisioning Service"
  type        = string
  sensitive   = true
}

variable "hermes_image" {
  description = "Hermes Agent container image (must include linux/arm64). The upstream image is enough for the agent platform; the Spark data-analysis scenario needs kubectl and the AWS CLI, so build hermes/Dockerfile with scripts/build-images.sh and set this to the result."
  type        = string
  default     = "docker.io/nousresearch/hermes-agent:v2026.4.23"
}

variable "hermes_cpu" {
  description = "CPU units per Hermes task (1024 = 1 vCPU)"
  type        = number
  default     = 2048
}

variable "hermes_memory" {
  description = "Memory in MB per Hermes task"
  type        = number
  default     = 4096
}

variable "eks_cluster_version" {
  description = "EKS Kubernetes version"
  type        = string
  default     = "1.35"
}

variable "eks_node_instance_types" {
  description = "Instance types for the Karpenter bootstrap node group"
  type        = list(string)
  default     = ["m7g.xlarge"]
}

variable "alb_deletion_protection" {
  description = "Enable deletion protection on the internal ALB (turn off before terraform destroy)"
  type        = bool
  default     = false
}
