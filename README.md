# Multi-Tenant AI Agent Platform on Amazon ECS Fargate (OpenClaw + Hermes)

Companion code for the AWS blog post
[Build an enterprise multi-tenant AI agent platform on Amazon ECS Fargate and Graviton: OpenClaw + Hermes in practice](https://aws.amazon.com/cn/blogs/china/graviton-build-enterprise-multi-tenant-ai-agent-platform-openclaw-hermes-agent-practice/)
(Chinese) and for the matching AWS Workshop Studio workshop.

It deploys two open source AI agents, [OpenClaw](https://github.com/openclaw/openclaw) and
[Hermes Agent](https://github.com/NousResearch/hermes-agent), side by side on Amazon ECS Fargate
(Graviton, ARM64). Every tenant gets a "slot": its own ECS services, its own Amazon EFS access
points and its own URL path. An optional second part lets the Hermes agent run Spark jobs on
Amazon EKS to analyse a public data set.

> **Not for production.** This is non-production sample code for learning and workshops. It has not been
> hardened or load tested. Review the [Security](#security) section and
> [`docs/threat-model.txt`](docs/threat-model.txt) before you put real data into it.

## Architecture

- **Amazon ECS on AWS Fargate (ARM64)**: one ECS service per slot for OpenClaw and one for Hermes.
- **Amazon EFS**: one access point per tenant and agent (own path, own uid/gid).
- **AWS KMS**: one customer managed key (`terraform/kms.tf`) encrypts EFS, DynamoDB, the ECR
  repository and the SSM secrets (admin password, session key, Cognito client secret).
- **Application Load Balancer + Amazon CloudFront**: HTTPS entry, path-based routing per slot
  (`/i/<slot>/` OpenClaw, `/h/<slot>/` Hermes).
- **Amazon Cognito**: OIDC sign-in for the self-service portal.
- **Amazon DynamoDB**: slot inventory and user-to-slot assignment (atomic conditional updates).
- **Amazon Bedrock**: model access (default model `moonshotai.kimi-k2.5`).
- **Provisioning service** (`provisioning/`): FastAPI app plus a small JavaScript page where users
  register and receive a slot.
- **Amazon EKS + Spark Operator** (optional scenario): Hermes submits Spark jobs with `kubectl`.

## Repository layout

```
terraform/      Infrastructure as code (VPC, ECS, EFS, ALB, CloudFront, Cognito, DynamoDB, EKS, IAM)
provisioning/   Provisioning service (FastAPI, static page, OIDC)
hermes/         Dockerfile: Hermes + sudo + kubectl + AWS CLI (only for the Spark scenario)
spark-s3/       Dockerfile: Spark 4.0.2 + S3A jars (only for the Spark scenario)
scripts/
  deploy-infra.sh             Terraform: state bucket + all infrastructure
  deploy.sh                   Application: build provisioning image, write EFS config, start services
  build-on-ec2.sh             Runs on a temporary ARM64 EC2 instance (called by deploy.sh through SSM)
  build-images.sh             Optional: build the Hermes and Spark images into your private ECR
  configure-feishu-hermes.sh  Optional: connect a Feishu bot to Hermes
  batch-provision.sh          Create many users at once (workshop facilitators)
```

## Two ways to deploy

Both use the same code and the same Terraform. They differ in who runs Terraform.

| | Self-service scripts (this repository) | AWS Workshop Studio |
|---|---|---|
| Audience | You, in your own account | Workshop participants |
| Infrastructure | You run `scripts/deploy-infra.sh` | A CloudFormation template starts an IDE and a CodeBuild project that clones this repository and runs `terraform apply`; results are written to SSM Parameter Store |
| Application | `scripts/deploy.sh` | The participant runs `scripts/deploy.sh` in the IDE |
| Terraform state | S3 bucket created by the script | S3 bucket created by the template |

The Workshop Studio content (CloudFormation template and lab guide) is maintained separately in
Workshop Studio and is not part of this repository. `terraform/main.tf` deliberately has no
`backend` block: `deploy-infra.sh` or the workshop template supplies it.

## Prerequisites

- An AWS account and credentials that can create VPC, ECS, EFS, ALB, CloudFront, Cognito,
  DynamoDB, EKS, IAM, SSM and S3 resources. Use a sandbox account.
- AWS CLI v2, Terraform 1.5 or newer, `jq`, `curl`, `tar`, `bash`.
- Amazon Bedrock access to the model `moonshotai.kimi-k2.5` in the target Region:

  ```bash
  aws bedrock list-foundation-models --region <region> \
    --query 'modelSummaries[?modelId==`moonshotai.kimi-k2.5`].modelId' --output text
  ```

  The output must be the model id. If it is empty, pick another Region.
- **VPC Block Public Access.** If it is turned on in the target Region (check with
  `aws ec2 describe-vpc-block-public-access-options`), creating the CloudFront VPC origin fails
  with "You can't update an endpoint group that has endpoints in a subnet with Block Public
  Access enabled". Add a Block Public Access exclusion (`allow-bidirectional`) for the VPC this
  stack creates while `deploy-infra.sh` runs, or turn the setting off for the test, and remove the
  exclusion when you delete the stack. The exclusion is not created by this sample.
- Network access from the build host and from the Fargate tasks to the container registries
  listed in [Container images](#container-images).

## Deploy with the scripts

```bash
git clone <this repository>
cd terraform
cp terraform.tfvars.example terraform.tfvars   # set aws_region and admin_password
cd ../scripts
bash deploy-infra.sh     # about 20-25 minutes (EKS and CloudFront are slow); safe to re-run
bash deploy.sh           # about 6 minutes
bash configure-feishu-hermes.sh   # optional
```

When `deploy.sh` finishes it prints the CloudFront URL. Open it, sign in as `admin` with the
`admin_password` you set, or register a user to receive a slot:

- Provisioning portal: `https://<cloudfront-domain>/`
- OpenClaw Control UI: `https://<cloudfront-domain>/i/<slot-id>/`
- Hermes Web UI: `https://<cloudfront-domain>/h/<slot-id>/`

## Container images

| Image | Default | Notes |
|---|---|---|
| OpenClaw | `ghcr.io/openclaw/openclaw:2026.4.21` | Upstream image, unchanged |
| Hermes | `docker.io/nousresearch/hermes-agent:v2026.4.23` | Upstream image. Enough for the agent platform |
| Hermes + tools | built from `hermes/Dockerfile` | Adds `sudo`, `kubectl`, AWS CLI. Needed for the Spark scenario |
| Spark | built from `spark-s3/Dockerfile` | Spark 4.0.2 plus `hadoop-aws` and AWS SDK jars for S3A |
| Provisioning | built by `deploy.sh` | From `provisioning/`, pushed to a private ECR repository |

`scripts/build-images.sh` first copies the upstream Hermes and Spark images into private ECR
repositories (`mt-hermes-base`, `mt-spark-base`), then builds the two optional images for
`linux/arm64` from those copies and pushes them to `mt-hermes` and `mt-spark` in your account.
The Dockerfiles take `BASE_IMAGE` with no default, so build them through the script. Do the same when `docker.io`, `ghcr.io` or
`public.ecr.aws` are not reachable from your network (for example in AWS China Regions): mirror
or build the images into private ECR and point `openclaw_image` and `hermes_image` in
`terraform.tfvars` at them.

The versions are pinned on purpose. The scripts patch files inside the Hermes image
(`auxiliary_client.py`, the Web UI `server.py`) and write OpenClaw configuration that matches
this OpenClaw release, so moving to a newer release needs a re-test. Hermes Web UI
(`nesquena/hermes-webui`) is pinned to `v0.51.30` in `scripts/build-on-ec2.sh`.

## Tested

Two end-to-end runs in `ap-south-1` (Mumbai) with `slot_count = 2` and Terraform 1.12.0: 2026-12-05
(default upstream images, then the Hermes image built by `scripts/build-images.sh`) and 2026-12-07
(commit e6896f8, with the customer managed KMS key, the CloudFront log bucket and the narrowed IAM
policies). In both, infrastructure and application deployment finished, the portal served and
assigned a slot, and OpenClaw and Hermes each answered a chat request through Amazon Bedrock
(Kimi K2.5). On 2026-12-05 the custom Hermes image provided `kubectl`, the AWS CLI and `sudo`; on
2026-12-07 `build-images.sh` built and pushed both images but they were not started. The Spark
data-analysis scenario, the Feishu integration and the Cognito sign-in flow were not run. These are
two runs, not a test suite.

## Multi-Region

IAM roles, CloudFront, the Cognito domain and S3 buckets carry the Region (and account id) in
their names, so the stack can be deployed to several Regions in one account. Change `aws_region`
in `terraform.tfvars` and deploy again.

## Clean up

CloudFront access logs go to a bucket the stack creates (`<project_name>-cf-logs-<region>-<account>`,
versioned, 90-day expiry); `terraform destroy` empties and deletes it. The internal ALB has deletion
protection off (`alb_deletion_protection`) because destroy fails on a protected load balancer.

Run `bash scripts/deploy-infra.sh destroy`. Terraform does not manage the temporary build
bucket `<project_name>-build-tmp-<region>-<account>`, the dataset bucket
`<project_name>-datasets-<region>-<account>` or the state bucket
`<project_name>-tfstate-<region>-<account>`; delete them yourself when you are done. Check the
EC2, EKS and CloudFront consoles afterwards.

## Cost

The stack creates billable resources while it runs: an EKS control plane and nodes, NAT
gateways, Fargate tasks (two per slot), EFS, CloudFront and Bedrock model calls. Delete it when
you are done.

## Security

- This sample is for learning and workshops, not production. It was tested only by the authors
  in the Regions and with the image versions named in this document.
- Tenant isolation is by separate ECS services, security groups, EFS access points and ALB path
  rules. It is not a hard multi-tenant boundary against hostile tenants: agents can run code
  and the sample gives the Hermes agent `sudo` inside its own container.
- **The portal login is a workshop shortcut, not a recommended pattern.** The provisioning
  service has its own user registration, its own password store in DynamoDB, a master `admin`
  password and its own signed session tokens, so that a workshop can start with no identity setup.
  For real use remove these endpoints and sign in only through Amazon Cognito (the user pool is
  already created by this stack, see the
  [Amazon Cognito documentation](https://docs.aws.amazon.com/cognito/latest/developerguide/what-is-amazon-cognito.html))
  or AWS IAM Identity Center, and map the verified identity to the admin role.
- The admin password, the session-signing key and the Cognito client secret are stored as
  SSM SecureString parameters encrypted with the customer managed key (`terraform/secrets.tf`) and
  injected into the task with the ECS `secrets` setting, so they are not in the task definition.
  The signing key is generated by Terraform. The values are still in the Terraform state; keep the
  state bucket private. The portal shows each user their gateway token. Use a strong admin
  password and restrict who can reach the CloudFront URL.
- OpenClaw is configured with `dangerouslyDisableDeviceAuth` and a host-header origin fallback so
  that it works behind CloudFront and the ALB. See `docs/threat-model.txt` for these and other
  trade-offs.
- Never commit `terraform.tfvars` or state files. Both are in `.gitignore`.

To report a security issue, see [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications).

## Third-party software

This repository contains no third-party source code. At deploy time it pulls, unmodified or
with scripted patches applied at runtime: OpenClaw (MIT), Hermes Agent (MIT), Hermes Web UI
(MIT), Apache Spark and the Spark Operator (Apache-2.0), Apache Hadoop `hadoop-aws`
(Apache-2.0), AWS SDK for Java (Apache-2.0), Terraform providers and the community module
`terraform-aws-modules/eks/aws` (Apache-2.0). Check the license of each before you reuse it.

## License

This library is licensed under the MIT-0 License. See the [LICENSE](LICENSE) file.
