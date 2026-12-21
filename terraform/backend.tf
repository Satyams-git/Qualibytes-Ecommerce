# Remote state in S3.
#
# Local state (terraform.tfstate on your laptop) is lost if the laptop is,
# cannot be shared with a team, and has no locking. With S3:
#   - the state is stored safely and versioned
#   - "use_lockfile" stops two people running apply at the same time
#     (Terraform 1.10+; older setups used a DynamoDB table for this)
#
# The bucket must exist BEFORE "terraform init". Create it once:
#   see "Step 2" in README.md
#
# The bucket name is passed at init time, so it is not hard-coded here:
#   terraform init -backend-config=backend.hcl
terraform {
  backend "s3" {
    key          = "qualibytes-shop/terraform.tfstate"
    encrypt      = true
    use_lockfile = true
  }
}
