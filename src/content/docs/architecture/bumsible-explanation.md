---
title: Shared Ansible Collection (bumsible)
description: Architectural overview of the bumuellp.bumsible Ansible collection for Debian-based K3s clusters, WireGuard full-mesh networking, routed UFW hardening, and Proxmox LXC K3s prerequisites.
sidebar:
  label: "Ansible Collection (bumsible)"
  order: 55
  badge:
    text: "Architecture"
    variant: "tip"
---

> 🔗 **Related**: [Architecture: Ecosystem Overview](./ecosystem-explanation.md) · [Cheat Sheet: Ansible Automation](../tools/ansible-cheatsheet.md) · [Architecture: K3s in Proxmox LXC & AMD GPU](../containers/k3s-in-lxc-amd-gpu-explanation.md)

**`bumuellp/bumsible`** packages reusable infrastructure roles as an Ansible collection (`bumuellp.bumsible`), keeping environment repositories limited to inventories, group variables, and thin playbooks.

---

## 📦 Collection Roles

| Role                        | Target Hosts | Responsibility                                                                                                                                                                                                                                         |
| :-------------------------- | :----------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`linux_baseline`**        | All          | Installs baseline packages (`curl`, `jq`, `nftables`, `iptables`, ...) and applies the kernel parameters set in `linux_baseline_sysctls` (empty by default; set `net.ipv4.ip_forward` here on routing nodes).                                          |
| **`host_security`**         | All          | Hardens SSH (`00-bumsible-hardening.conf`), configures admin sudoers, and manages UFW with a default-deny routed policy plus configurable forwarding rules (UFW is skipped inside containers).                                                         |
| **`wireguard_mesh`**        | All          | Generates keypairs on-host and renders a full-mesh `wg0.conf` (default MTU `1420`) as the cluster's underlay VPN.                                                                                                                                      |
| **`lxc_nested_containers`** | LXC Core     | Installs an early-boot systemd unit (`/dev/kmsg` symlink + `mount --make-rshared /`) and optionally reports passthrough device GIDs.                                                                                                                   |
| **`k3s`**                   | Core & Edge  | Installs K3s as control plane (`k3s_mode: server`) or worker (`k3s_mode: agent`), with configurable Flannel backend, labels, and taints. `LimitMEMLOCK=infinity` (`k3s_memlock_infinity`) and the kubeconfig fetch (`k3s_kubeconfig_dest`) are opt-in. |

The collection also ships the playbooks `harden_host`, `wireguard_mesh`, and `k3s_cluster`, which combine these roles.

---

## 🔌 Consumption Pattern

In your environment repository's `ansible/requirements.yml`:

```yaml
---
collections:
  - name: https://github.com/bumuellp/bumsible.git
    type: git
    version: v2.0.0
```

Install with `ansible-galaxy collection install -r ansible/requirements.yml`, then invoke `bumuellp.bumsible.<role>` from a concise `bootstrap.yml` playbook.

Pin a release tag instead of `main`, because a new major version can rename variables. Since v2.0.0, every variable starts with the name of its role, for example `host_security_ssh_port`. The [changelog](https://github.com/bumuellp/bumsible/blob/main/CHANGELOG.md) lists the old and new names.

---

## 🔗 Related Documentation & Context

- [Architecture: Ecosystem Overview](./ecosystem-explanation.md)
- [Cheat Sheet: Ansible Automation](../tools/ansible-cheatsheet.md)
- [Architecture: Tofu-Bum Modules](./tofu-bum-explanation.md)
