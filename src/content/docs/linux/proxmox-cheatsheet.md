---
title: Proxmox VE Cheat Sheet
description: High-density command reference for Proxmox VE LXC management (pct), template downloads (pveam), RBAC/API tokens (pveum), ZFS datasets, and systemd-boot kernel updates.
sidebar:
  label: "Proxmox VE"
  order: 95
  badge:
    text: "Cheat Sheet"
    variant: "note"
---

> 🔗 **Related**: [Runbook: Proxmox Host Bootstrap](./proxmox-host-bootstrap-runbook.md) · [Architecture: K3s in Proxmox LXC & AMD GPU](../containers/k3s-in-lxc-amd-gpu-explanation.md) · [Cheat Sheet: OpenTofu](../tools/opentofu-cheatsheet.md)

Quick CLI reference for administering **Proxmox VE 9.x** hosts, LXC containers, ZFS datasets, and API tokens.

---

## ⚡ LXC Lifecycle (`pct`)

```bash
# List all LXC containers and status
pct list

# Start, stop, or reboot container 200
pct start 200
pct stop 200
pct reboot 200

# Open an interactive root shell inside container 200
pct enter 200

# Run a single command inside container 200 without entering
pct exec 200 -- systemctl status k3s --no-pager

# Print full LXC configuration (/etc/pve/lxc/200.conf)
pct config 200
```

---

## 📸 LXC ZFS Snapshots & Rollback (`pct snapshot`)

When Proxmox is installed on ZFS, container snapshots are instant and copy-on-write:

```bash
# Take an instant snapshot before a risky change or K3s upgrade
pct snapshot 200 pre-upgrade

# List all snapshots on container 200
pct listsnapshot 200

# Roll back container 200 to a snapshot
pct rollback 200 pre-upgrade

# Delete an old snapshot once verified
pct delsnapshot 200 pre-upgrade
```

> [!TIP]
> Mount large, reproducible data (such as 300 GB+ LLM weights) on a separate ZFS dataset (`rpool/llm-models`) and bind-mount it, so Proxmox backups (`vzdump`) stay fast and small.

Containers with host bind mounts need a different snapshot method:

> [!CAUTION]
> `pct snapshot` fails with `snapshot feature is not available` while the container has a host bind mount (such as `mp0: /srv/llm-models`); `backup=0` does not change that. Snapshot the rootfs dataset on the host instead. This does not save the container config (`/etc/pve/lxc/200.conf`):
>
> ```bash
> # Find the rootfs dataset (default storage: rpool/data/subvol-<ctid>-disk-0)
> pct config 200 | grep rootfs
>
> zfs snapshot rpool/data/subvol-200-disk-0@pre-upgrade
>
> # Roll back (discards all rootfs changes since the snapshot)
> pct stop 200
> zfs rollback rpool/data/subvol-200-disk-0@pre-upgrade
> pct start 200
> ```

---

## 📦 LXC Templates (`pveam`) & Device Configuration (`pct set`)

| Command                                                        | Purpose                                                                |
| :------------------------------------------------------------- | :--------------------------------------------------------------------- |
| `pveam update`                                                 | Refresh the local LXC template catalog index.                          |
| `pveam available --section system \| grep debian-13`           | Find the latest Debian 13 (Trixie) standard template.                  |
| `pveam download local <template.tar.zst>`                      | Download template to `local` storage (`/var/lib/vz/template/cache/`).  |
| `pct list` / `pveam list local`                                | Verify created containers and downloaded templates.                    |
| `pct set 200 -mp0 /srv/llm-models,mp=/srv/llm-models,backup=0` | Bind-mount a host directory without including it in backups.           |
| `pct set 200 -dev0 /dev/kfd,gid=<render-gid>,mode=0660`        | Pass through a host device node with GID from `stat -c '%g' /dev/kfd`. |

---

## 🔑 RBAC & API Tokens (`pveum`)

Create a least-privilege Proxmox API token for OpenTofu (`bpg/proxmox`) or automation:

```bash
# 1. Create a scoped role for LXC provisioning (Proxmox VE 9+: use VM.GuestAgent.Audit instead of retired VM.Monitor)
pveum role add OpenTofuLXC -privs "Datastore.AllocateSpace Datastore.Audit Pool.Allocate Sys.Audit Sys.Console Sys.Modify VM.Allocate VM.Audit VM.Clone VM.Config.CDROM VM.Config.CPU VM.Config.Cloudinit VM.Config.Disk VM.Config.HWType VM.Config.Memory VM.Config.Network VM.Config.Options VM.Migrate VM.GuestAgent.Audit VM.PowerMgmt SDN.Use"

# 2. Create user and bind role
pveum user add terraform@pve
pveum aclmod / -user terraform@pve -role OpenTofuLXC

# 3. Generate API token (copy the printed secret immediately)
pveum user token add terraform@pve tofu-token --privsep=0
```

> [!NOTE]
> Proxmox API restricts raw host bind mounts (`mp0: /srv/...`) and `device_passthrough` (`/dev/kfd`, `/dev/dri/*`) to `root@pam`. An API token is not enough, even one created for `root@pam`. If your OpenTofu module uses those, either log in with the `root@pam` username and password, or keep the token and set `root_ticket = true` in the `bpg/proxmox` provider's `ssh` block (needs SSH access as `root`; node-level API calls then run with full root rights).

---

## 💾 ZFS, Kernel Boot & VM Quick Reference

| Tool / Command                                                     | Purpose                                                          |
| :----------------------------------------------------------------- | :--------------------------------------------------------------- |
| `zfs list`                                                         | Show all ZFS pools, datasets, and mountpoints.                   |
| `zfs set atime=off rpool`                                          | Disable access-time metadata writes on SSD/NVMe pools.           |
| `zfs create -o compression=off -o mountpoint=/srv/data rpool/data` | Create an uncompressed dataset for pre-compressed blobs/weights. |
| `cat /sys/module/zfs/parameters/zfs_arc_max`                       | Verify active ZFS ARC memory ceiling (in bytes).                 |
| `proxmox-boot-tool status`                                         | Check whether host boots via `systemd-boot` (ZFS UEFI) or GRUB.  |
| `proxmox-boot-tool refresh`                                        | Sync `/etc/kernel/cmdline` changes to all EFI system partitions. |
| `qm list` / `qm start <vmid>`                                      | Equivalent CLI for KVM virtual machines (vs. `pct` for LXC).     |

---

## 🔗 Related Documentation & Context

- [Runbook: Proxmox Host Bootstrap](./proxmox-host-bootstrap-runbook.md)
- [Architecture: K3s in Proxmox LXC & AMD GPU](../containers/k3s-in-lxc-amd-gpu-explanation.md)
- [Cheat Sheet: OpenTofu](../tools/opentofu-cheatsheet.md)
- [Cheat Sheet: Ansible Automation](../tools/ansible-cheatsheet.md)
