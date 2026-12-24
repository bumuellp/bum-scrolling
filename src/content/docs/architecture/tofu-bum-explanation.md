---
title: Reusable OpenTofu Modules (tofu-bum)
description: Architectural overview of the tofu-bum module library covering Hetzner Cloud compute/storage/firewalls, Proxmox VE K3s LXC provisioning, and S3 state locking templates.
sidebar:
  label: "OpenTofu Modules (tofu-bum)"
  order: 50
  badge:
    text: "Architecture"
    variant: "tip"
---

> 🔗 **Related**: [Architecture: Ecosystem Overview](./ecosystem-explanation.md) · [Cheat Sheet: OpenTofu](../tools/opentofu-cheatsheet.md) · [Architecture: Bumsible Collection](./bumsible-explanation.md)

**`bumuellp/tofu-bum`** provides versioned, reusable [OpenTofu](https://opentofu.org) modules so environment repositories declare infrastructure composition rather than duplicating provider boilerplate.

---

## 📦 Module Catalog

| Module                                | Provider              | Purpose                                                                                                                                |
| :------------------------------------ | :-------------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| **`modules/hcloud-volume`**           | `hetznercloud/hcloud` | Persistent block volume with delete protection and predictable device paths.                                                           |
| **`modules/hcloud-firewall`**         | `hetznercloud/hcloud` | Dynamic firewall rules with protocol, port, and CIDR filtering.                                                                        |
| **`modules/hcloud-ephemeral-server`** | `hetznercloud/hcloud` | Ephemeral compute server with automatic volume attachment and cloud-init.                                                              |
| **`modules/proxmox-k3s-lxc`**         | `bpg/proxmox`         | Privileged, nesting-enabled Debian LXC container with native GPU `device_passthrough` (`/dev/kfd`, `/dev/dri/*`) and host bind mounts. |

---

## 🔌 Consumption Pattern

Environment repositories reference pinned SemVer Git tags rather than copying `.tf` modules:

```hcl
module "k3s_core_lxc" {
  source = "git::https://github.com/bumuellp/tofu-bum.git//modules/proxmox-k3s-lxc?ref=v1.1.0"

  node_name           = "pve"
  vm_id               = 200
  hostname            = "k3s-core"
  template_file_id    = "local:vztmpl/debian-13-standard_13.0-1_amd64.tar.zst"
  cpu_cores           = 12
  memory_dedicated_mb = 118784
  ipv4_address        = "10.10.10.2/24"
  ipv4_gateway        = "10.10.10.1"
  ssh_public_keys     = [var.ssh_public_key]
}
```

---

## 🛡️ Quality Gates

- Every module enforces `tofu fmt -check`, `tofu validate`, `tofu test` (mocked provider unit tests), `trivy config` IaC scanning, and `trufflehog` secret scanning via `cabumtain-hook` and `lights-camera-bum-action`.
- Standard S3 backend templates (`templates/backend-s3.tf.example`) provide native OpenTofu state locking (`use_lockfile = true`).

---

## 🔗 Related Documentation & Context

- [Architecture: Ecosystem Overview](./ecosystem-explanation.md)
- [Cheat Sheet: OpenTofu](../tools/opentofu-cheatsheet.md)
- [Architecture: K3s in Proxmox LXC & AMD GPU](../containers/k3s-in-lxc-amd-gpu-explanation.md)
