---
title: OpenTofu Cheat Sheet
description: High-density command reference for OpenTofu initialization, formatting, validation, planning, state inspection, and S3 native lockfile backends.
sidebar:
  label: "OpenTofu"
  order: 65
  badge:
    text: "Cheat Sheet"
    variant: "note"
---

> 🔗 **Related**: [Architecture: Tofu-Bum Modules](../architecture/tofu-bum-explanation.md) · [Cheat Sheet: Proxmox VE](../linux/proxmox-cheatsheet.md) · [Cheat Sheet: Ansible Automation](./ansible-cheatsheet.md)

Quick CLI reference for **OpenTofu** (`tofu`) declarative infrastructure workflows.

---

## ⚡ Quick Start & Core Lifecycle

```bash
# Initialize providers and backend in a target directory
tofu -chdir=iac init

# Format all .tf files recursively and check formatting in CI
tofu fmt -recursive
tofu fmt -check -recursive

# Validate syntax and provider schemas
tofu -chdir=iac validate

# Preview execution plan and apply changes
tofu -chdir=iac plan -out=tfplan
tofu -chdir=iac apply tfplan
```

---

## 📊 Command & Flag Matrix

| Command / Flag             | Syntax                                                                      | Purpose / When Useful                                              |
| :------------------------- | :-------------------------------------------------------------------------- | :----------------------------------------------------------------- |
| **`init -backend=false`**  | `tofu init -backend=false`                                                  | Validate reusable modules in CI without remote state credentials.  |
| **`init -upgrade`**        | `tofu init -upgrade`                                                        | Refresh `.terraform.lock.hcl` to newest allowed provider versions. |
| **`plan -destroy`**        | `tofu plan -destroy`                                                        | Preview resource teardown before running `tofu destroy`.           |
| **`apply -target=...`**    | `tofu apply -target=module.vm`                                              | Scope an emergency apply to a single resource or module.           |
| **`state list`**           | `tofu state list`                                                           | List all resources currently tracked in state.                     |
| **`state show <addr>`**    | `tofu state show module.k3s.proxmox_virtual_environment_container.this`     | Inspect full attributes of a tracked resource.                     |
| **`state mv <src> <dst>`** | `tofu state mv old_addr new_addr`                                           | Refactor module/resource names without destroying infrastructure.  |
| **`import <addr> <id>`**   | `tofu import module.k3s.proxmox_virtual_environment_container.this pve/200` | Adopt existing Proxmox LXC (`<node>/<vm_id>`) into state.          |
| **`output -json`**         | `tofu output -json`                                                         | Export outputs for downstream Ansible/CI scripts.                  |

---

## 🗄️ Native S3 State Locking Pattern

OpenTofu supports native S3 lockfiles (`use_lockfile = true`) without requiring DynamoDB. This example targets S3-compatible storage outside AWS:

```hcl
terraform {
  backend "s3" {
    bucket                      = "tf-state-bucket"
    key                         = "env/prod/terraform.tfstate"
    region                      = "eu-central"
    use_lockfile                = true
    use_path_style              = true
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true

    endpoints = {
      s3 = "https://s3.example.com"
    }
  }
}
```

---

## 🔗 Related Documentation & Context

- [Architecture: Tofu-Bum Modules](../architecture/tofu-bum-explanation.md)
- [Cheat Sheet: Proxmox VE](../linux/proxmox-cheatsheet.md)
- [Cheat Sheet: Pre-Commit Framework](./pre-commit-cheatsheet.md)
