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

| Role                  | Target Hosts | Responsibility                                                                                                                            |
| :-------------------- | :----------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| **`common`**          | All          | Installs baseline packages (`procps`, `curl`, `iptables`) and enables `net.ipv4.ip_forward` (skips reload inside LXC).                    |
| **`host_security`**   | All          | Hardens SSH (`00-bumsible-hardening.conf`), configures admin sudoers, and applies routed UFW (`DEFAULT_FORWARD_POLICY=DROP` + CNI rules). |
| **`wireguard_host`**  | All          | Generates keypairs on-host and renders a zero-SPOF full-mesh `wg0.conf` with tuned MTU (`1420`) as the cluster's underlay VPN.            |
| **`k3s_lxc_prereqs`** | LXC Core     | Installs early-boot systemd unit (`/dev/kmsg` symlink + `mount --make-rshared /` before `k3s.service`) and inspects GPU device GIDs.      |
| **`k3s_server`**      | Core         | Installs K3s control plane with `LimitMEMLOCK=infinity`, Flannel CNI (`wireguard-native` or VXLAN over `wg0`), and fetches `kubeconfig`.  |
| **`k3s_agent`**       | Edge Workers | Joins worker nodes with configurable labels, `NoSchedule` taints, and kubelet image GC thresholds.                                        |

---

## 🔌 Consumption Pattern

In your environment repository's `ansible/requirements.yml`:

```yaml
---
collections:
  - name: https://github.com/bumuellp/bumsible.git
    type: git
    version: main
```

Install with `ansible-galaxy collection install -r ansible/requirements.yml`, then invoke `bumuellp.bumsible.<role>` from a concise `bootstrap.yml` playbook.

---

## 🔗 Related Documentation & Context

- [Architecture: Ecosystem Overview](./ecosystem-explanation.md)
- [Cheat Sheet: Ansible Automation](../tools/ansible-cheatsheet.md)
- [Architecture: Tofu-Bum Modules](./tofu-bum-explanation.md)
