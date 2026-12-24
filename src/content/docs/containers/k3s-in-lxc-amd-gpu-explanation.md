---
title: K3s Inside Proxmox Privileged LXC with AMD APU Sharing
description: Architectural explanation of running K3s inside a Proxmox VE 9.x privileged LXC to share an AMD APU without VFIO reset bugs.
sidebar:
  label: "K3s in LXC & AMD GPU"
  order: 45
  badge:
    text: "Architecture"
    variant: "tip"
---

> 🔗 **Related**: [Runbook: Proxmox Host Bootstrap](../linux/proxmox-host-bootstrap-runbook.md) · [Cheat Sheet: Proxmox VE](../linux/proxmox-cheatsheet.md) · [Architecture: Bumsible Collection](../architecture/bumsible-explanation.md)

Running **K3s** with local AI inference workloads on an AMD Ryzen AI APU (such as Strix Point `gfx1150` / Radeon 890M with 128 GB unified DDR5) presents a key virtualization choice: **KVM VM with VFIO PCIe passthrough** vs. **Proxmox Privileged LXC with native device sharing**.

---

## ⚖️ Privileged LXC vs. KVM VM (VFIO iGPU Passthrough)

| Dimension                    | Proxmox Privileged LXC                                                                                                                     | KVM VM + VFIO Passthrough                                                                        |
| :--------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------- |
| **AMD APU Reset Bug**        | **Eliminated.** Host owns `amdgpu`; container/pod restarts never hang the iGPU.                                                            | **Severe.** Guest reboots routinely lock the iGPU until a hard Proxmox host power cycle.         |
| **Unified Memory (UMA/GTT)** | **Unfragmented.** Host `amdgpu` + `ttm` shares the full memory pool dynamically.                                                           | **Statically sliced.** VM RAM is locked away from the host; requires VBIOS + GOP ROM extraction. |
| **Multi-Pod GPU Sharing**    | **Native.** `/dev/kfd`, `/dev/dri/renderD128`, and `/dev/dri/card0` pass directly to K3s pods.                                             | Isolated inside a single VM; requires host driver blacklisting.                                  |
| **Snapshots & Storage**      | Instant copy-on-write snapshots of the rootfs dataset (`zfs snapshot`; `pct snapshot` is unavailable while a host bind mount is attached). | Heavier VM disk snapshots; complicated by attached `hostpci` devices.                            |
| **Isolation Trade-off**      | Shares the host Linux kernel; mitigated via non-root pods and edge separation.                                                             | Stronger hardware/kernel boundary.                                                               |

---

## 🏗️ System Topology & Defense-in-Depth

```mermaid
flowchart TB
    subgraph HOST["Proxmox VE 9.x Host (Debian 13, Kernel 6.17+, ZFS 8GB ARC)"]
        GPU["AMD Radeon 890M (amdgpu + ttm GTT)<br>/dev/kfd · /dev/dri/card0 · /dev/dri/renderD128"]
        ZFS["ZFS Dataset: /srv/llm-models<br>(compression=off)"]
    end

    subgraph LXC["Privileged LXC (Debian 13, nesting=1, unconfined, memlock=unlimited)"]
        PREREQ["systemd: lxc-nested-containers.service<br>(/dev/kmsg symlink + mount --make-rshared /)"]
        K3S["K3s Control Plane (containerd + Flannel WireGuard)"]
        POD["Non-Root AI Pods<br>(runAsNonRoot: true, UID 1000, drop ALL)"]
    end

    GPU -->|device_passthrough| LXC
    ZFS -->|mp0 bind mount backup=0| LXC
    PREREQ --> K3S --> POD
```

### Mitigating the Privileged LXC Surface

1. **Perimeter Separation**: Public internet traffic terminates strictly on stateless edge K3s worker nodes behind Traefik, Authelia, and CrowdSec; the LXC control plane is only reachable over a WireGuard mesh.
2. **Non-Root Pod Hardening**: Workloads inside K3s run with `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `capabilities.drop: ["ALL"]`, and `supplementalGroups` matching the host `video` and `render` GIDs.
3. **Unified Debian 13 OS**: Standardizing Proxmox host, the K3s LXC, and 2 GB RAM edge VPS nodes on **Debian 13 (Trixie)** eliminates `snapd` overhead (~150–250 MB idle RAM on edge nodes) and keeps `systemd`/`apt` behavior identical everywhere.

---

## 🔧 Required LXC & Systemd Contracts

### 1. Host LXC Directives (`/etc/pve/lxc/<ctid>.conf`)

Beyond `nesting=1` and `dev0:`/`dev1:`/`dev2:` device passthrough for `/dev/kfd`, `/dev/dri/renderD128`, and `/dev/dri/card0`, GPU memory locking requires:

```ini
lxc.apparmor.profile: unconfined
lxc.prlimit.memlock: unlimited
```

:::caution[Security Trade-off: lxc.apparmor.profile: unconfined]
Combining `unprivileged = false` with `lxc.apparmor.profile: unconfined` disables host-side AppArmor MAC enforcement, making root inside the LXC effectively equivalent to root on the Proxmox host (a trust boundary comparable to bare-metal K3s). Keep the LXC single-tenant and rely on perimeter separation plus Kubernetes workload hardening (`runAsNonRoot`, `capabilities.drop: ["ALL"]`, `seccompProfile: RuntimeDefault`, default-deny `NetworkPolicy`).

For stricter host-side defense-in-depth, replace `unconfined` with a custom Proxmox host AppArmor profile extending `lxc-container-default-with-nesting` (permitting `overlay`/`tmpfs`/`rshared` mounts, `/dev/kfd`, `/dev/dri/**`, and `/proc/sys/net/**`). Test in complain mode (`aa-complain`) and check `dmesg | grep apparmor` before enforcing, as `containerd`, K3s, or kernel upgrades can introduce new denials.
:::

### 2. Early-Boot Systemd Unit Inside LXC

Kubelet requires `/dev/kmsg` (absent by default in LXC) and shared root mount propagation (`rshared`) before `k3s.service` starts:

```ini
[Unit]
Description=K3s LXC Prerequisites (/dev/kmsg symlink and shared root mount propagation)
DefaultDependencies=no
Before=k3s.service k3s-agent.service
After=local-fs.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c 'test -e /dev/kmsg || ln -s /dev/console /dev/kmsg; mount --make-rshared /'

[Install]
WantedBy=multi-user.target
```

---

## 🔗 Related Documentation & Context

- [Runbook: Proxmox Host Bootstrap](../linux/proxmox-host-bootstrap-runbook.md)
- [Cheat Sheet: Proxmox VE](../linux/proxmox-cheatsheet.md)
- [Architecture: Bumsible Collection](../architecture/bumsible-explanation.md)
- [Architecture: Tofu-Bum Modules](../architecture/tofu-bum-explanation.md)
