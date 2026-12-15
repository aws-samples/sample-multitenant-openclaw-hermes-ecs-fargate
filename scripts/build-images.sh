#!/bin/bash
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
# build-images.sh - Build the optional Hermes and Spark images (linux/arm64)
# and push them to private Amazon ECR repositories in your account.
#
# Needed only for the Spark data-analysis scenario (Hermes needs kubectl and the
# AWS CLI; Spark needs the S3A jars). It is also the way to deploy in a Region or
# network where docker.io / ghcr.io / public.ecr.aws are not reachable: build
# once where they are reachable, or mirror the base images first.
#
# Usage: bash build-images.sh [--region <region>] [--dry-run]
# Requires: docker (with buildx), aws CLI, permissions to create ECR repositories.
set -euo pipefail

REGION="${AWS_REGION:-$(aws configure get region 2>/dev/null || true)}"
DRY_RUN=false
while [ $# -gt 0 ]; do
  case "$1" in
    --region) REGION="${2:?--region needs a value}"; shift 2 ;;
    --dry-run) DRY_RUN=true; shift ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "ERROR: unknown option: $1" >&2; exit 1 ;;
  esac
done
[ -n "$REGION" ] || { echo "ERROR: no Region; use --region or set AWS_REGION" >&2; exit 1; }

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ACCOUNT="$(aws sts get-caller-identity --query Account --output text --region "$REGION")"
REGISTRY="${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com"
HERMES_TAG="2026.4.23"
SPARK_TAG="4.0.2"
# Upstream base images. They are copied into your own ECR repositories first and the
# Dockerfiles build FROM that copy, so the build does not depend on Docker Hub at build time.
HERMES_UPSTREAM="docker.io/nousresearch/hermes-agent:v2026.4.23"
SPARK_UPSTREAM="docker.io/library/spark:4.0.2"

echo "Region:   $REGION"
echo "Registry: $REGISTRY"
echo "Images:   mt-hermes:${HERMES_TAG} (from hermes/), mt-spark:${SPARK_TAG} (from spark-s3/); base images are mirrored to mt-hermes-base and mt-spark-base"
if $DRY_RUN; then echo "(dry run, nothing built or pushed)"; exit 0; fi

aws ecr get-login-password --region "$REGION" |
  docker login --username AWS --password-stdin "$REGISTRY"

ensure_repo() {
  aws ecr describe-repositories --repository-names "$1" --region "$REGION" >/dev/null 2>&1 ||
    aws ecr create-repository --repository-name "$1" --region "$REGION" \
      --image-scanning-configuration scanOnPush=true >/dev/null
}

# Copy the upstream multi-architecture image into a private ECR repository (registry to registry)
mirror() {
  local upstream="$1" repo="$2" tag="$3"
  ensure_repo "$repo"
  docker buildx imagetools create --tag "${REGISTRY}/${repo}:${tag}" "$upstream"
}

build_push() {
  local repo="$1" tag="$2" dir="$3" base="$4"
  ensure_repo "$repo"
  docker buildx build --platform linux/arm64 --build-arg "BASE_IMAGE=${base}" \
    -t "${REGISTRY}/${repo}:${tag}" --push "$dir"
}

mirror "$HERMES_UPSTREAM" mt-hermes-base "$HERMES_TAG"
mirror "$SPARK_UPSTREAM" mt-spark-base "$SPARK_TAG"
build_push mt-hermes "$HERMES_TAG" "$ROOT/hermes" "${REGISTRY}/mt-hermes-base:${HERMES_TAG}"
build_push mt-spark "$SPARK_TAG" "$ROOT/spark-s3" "${REGISTRY}/mt-spark-base:${SPARK_TAG}"

echo ""
echo "Done. Put this in terraform/terraform.tfvars, then re-run scripts/deploy-infra.sh:"
echo "  hermes_image = \"${REGISTRY}/mt-hermes:${HERMES_TAG}\""
echo "Use this image in the Spark job manifest:"
echo "  ${REGISTRY}/mt-spark:${SPARK_TAG}"
