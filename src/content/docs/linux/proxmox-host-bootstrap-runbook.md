---
title: Proxmox VE 9.x Host Bootstrap Runbook
description: Step-by-step runbook for installing Proxmox VE 9.x on ZFS, capping ARC, configuring AMD APU dynamic unified memory, pre-loading LXC kernel modules, and running Proxmox over Wi-Fi with a NAT bridge.
sidebar:
  label: "Proxmox Host Bootstrap"
  order: 75
  badge:
    text: "Runbook"
    variant: "success"
---

> 🔗 **Related**: [Cheat Sheet: Proxmox VE](./proxmox-cheatsheet.md) · [Architecture: K3s in Proxmox LXC & AMD GPU](../containers/k3s-in-lxc-amd-gpu-explanation.md) · [Runbook: Kubernetes UFW Routing](./k8s-ufw-routing-runbook.md)

This runbook covers the one-time bare-metal setup of a **Proxmox VE 9.x** (Debian 13 Trixie base, Kernel 6.17+) host designed to run nested K3s inside a privileged LXC container with shared AMD APU unified memory and optional Wi-Fi uplink.

---

## 📋 Prerequisites & BIOS Checklist

- [ ] **SVM / AMD-V**: Enabled (`SVM Lock` Enabled is safe when `SVM Mode` is Enabled).
- [ ] **UMA Frame Buffer Size**: `Auto` or `512M` (do **not** statically carve 32–64 GB in BIOS; Linux `amdgpu`/`ttm` allocates GTT dynamically).
- [ ] **Restore on AC Power Loss**: `Always On` / `Power On`.
- [ ] **Secure Boot**: Disabled.
- [ ] **Installer Storage**: Select **ZFS (RAID0)** with `ashift=12`, `compress=on` (`lz4`), and set **ARC max size** to `8192` MiB (8 GB).
- [ ] **Pin Network Interface Names**: Enabled during installation so kernel upgrades never rename NICs.

---

## 🛠️ Step 1: Switch Repositories to No-Subscription (DEB822)

Proxmox VE 9.x uses DEB822 `.sources` files where an omitted `Enabled:` key defaults to enabled. Disable both `pve-enterprise` and `ceph` enterprise repositories before updating:

```bash
sed -i 's/^Enabled: yes/Enabled: no/' /etc/apt/sources.list.d/pve-enterprise.sources /etc/apt/sources.list.d/ceph.sources 2>/dev/null || true
grep -q '^Enabled:' /etc/apt/sources.list.d/pve-enterprise.sources || echo "Enabled: no" >> /etc/apt/sources.list.d/pve-enterprise.sources
grep -q '^Enabled:' /etc/apt/sources.list.d/ceph.sources || echo "Enabled: no" >> /etc/apt/sources.list.d/ceph.sources

cat <<'EOF' > /etc/apt/sources.list.d/pve-no-subscription.sources
Types: deb
URIs: http://download.proxmox.com/debian/pve
Suites: trixie
Components: pve-no-subscription
Signed-By: /usr/share/keyrings/proxmox-archive-keyring.gpg
EOF

apt update && apt full-upgrade -y
```

---

## 💾 Step 2: Cap ZFS ARC & Create Un-Snapshotted Data Dataset

If you did not set ARC max in the installer, pin it to 8 GB so ZFS never starves GPU unified memory:

```bash
echo "options zfs zfs_arc_max=8589934592" > /etc/modprobe.d/zfs.conf

# Disable access-time writes and create an uncompressed dataset for large model blobs
zfs set atime=off rpool
zfs create -o compression=off -o mountpoint=/srv/llm-models rpool/llm-models
```

---

## ⚙️ Step 3: Pre-Load LXC Kernel Modules & Configure AMD GTT

LXC containers share the host kernel and cannot `modprobe` modules themselves. Pre-load K3s, WireGuard, and netfilter modules on the host:

```bash
cat <<'EOF' > /etc/modules-load.d/k3s-lxc.conf
overlay
br_netfilter
wireguard
ip_tables
ip6_tables
xt_conntrack
nf_conntrack
EOF
```

On ZFS UEFI systems, Proxmox boots via **`systemd-boot`** (`/etc/kernel/cmdline`), not GRUB. Check `/etc/kernel/cmdline` (ensure `nomodeset` is **not** present) and append dynamic unified VRAM limits (example: ~108 GiB on a 128 GB host):

```bash
cat /etc/kernel/cmdline
sed -i 's/$/ amdgpu.gttsize=110592 ttm.pages_limit=28311552/' /etc/kernel/cmdline
proxmox-boot-tool refresh
update-initramfs -u -k all
reboot
```

<details>
<summary>Verify host kernel, ARC cap, and GPU nodes after reboot</summary>

```bash
uname -r                                     # Expect 6.17+
cat /sys/module/zfs/parameters/zfs_arc_max   # Expect 8589934592
ls -l /dev/kfd /dev/dri/                     # Expect kfd, card0, renderD128
lsmod | grep -E "amdgpu|overlay|br_netfilter|wireguard"
```

</details>

---

## 📶 Step 4: Optional — Proxmox Over Wi-Fi + NAT Bridge (`vmbr0`)

Linux bridges (`vmbr0`) cannot directly bridge a Wi-Fi client interface (802.11 rejects multiple guest MACs). When running Proxmox on Wi-Fi without Ethernet:

1. **Install `wpasupplicant`** (using temporary Ethernet or USB phone tethering).
2. **Use `systemd`'s `wpa_supplicant@<iface>.service`** instead of `ifupdown2`'s `wpa-conf` hook (which often fails `if-pre-up.d` checks).
3. **Single-quote SSIDs/passphrases** containing `!` so Bash does not trigger history expansion.

```bash
# Confirm real Wi-Fi interface name (e.g. wlp194s0)
ip -br link

# Generate config and prepend systemd control socket + country header
wpa_passphrase 'YOUR_SSID' 'YOUR_WIFI_PASSWORD' > /etc/wpa_supplicant/wpa_supplicant-wlp194s0.conf
sed -i '1i ctrl_interface=DIR=/run/wpa_supplicant GROUP=netdev\nupdate_config=1\ncountry=DE\n' /etc/wpa_supplicant/wpa_supplicant-wlp194s0.conf
chmod 600 /etc/wpa_supplicant/wpa_supplicant-wlp194s0.conf

cat <<'EOF' > /etc/network/interfaces
auto lo
iface lo inet loopback

auto wlp194s0
iface wlp194s0 inet static
    address 192.168.1.50/24
    gateway 192.168.1.1
    dns-nameservers 192.168.1.1 1.1.1.1

auto vmbr0
iface vmbr0 inet static
    address 10.10.10.1/24
    bridge-ports none
    bridge-stp off
    bridge-fd 0
    post-up   echo 1 > /proc/sys/net/ipv4/ip_forward
    post-up   iptables -t nat -A POSTROUTING -s '10.10.10.0/24' -o wlp194s0 -j MASQUERADE
    post-down iptables -t nat -D POSTROUTING -s '10.10.10.0/24' -o wlp194s0 -j MASQUERADE

source /etc/network/interfaces.d/*
EOF

systemctl enable --now wpa_supplicant@wlp194s0.service
ifreload -a
```

<details>
<summary>Troubleshooting USB tethering, AppArmor dhclient, and IPv6 apt stalls</summary>

- **`dhclient` shows AppArmor `DENIED` or `Address already assigned`**: Proxmox's installer often leaves a dead `default` route on `vmbr0`. Run `ip route del default dev vmbr0` and `echo "nameserver 1.1.1.1" > /etc/resolv.conf`.
- **`apt` hangs at `0% [Connecting...]`**: Force IPv4 if your ISP/router has broken IPv6:
  ```bash
  echo 'Acquire::ForceIPv4 "true";' > /etc/apt/apt.conf.d/99force-ipv4
  ```

</details>

---

## 🛡️ Step 5: Lightweight Host Backup & LXC Snapshots

Instead of imaging the entire bare-metal NVMe with `dd`, back up the `< 1 MB` Proxmox host configuration directory from your workstation once bootstrap is complete:

```bash
ssh root@<PROXMOX_IP> 'tar -czf - /etc/network/interfaces /etc/wpa_supplicant /etc/modprobe.d/zfs.conf /etc/modules-load.d/k3s-lxc.conf /etc/kernel/cmdline /etc/apt/sources.list.d /etc/pve' > proxmox-host-etc-backup.tar.gz
```

Once your K3s LXC (`200`) is running, use instant ZFS snapshots before any upgrade (`pct snapshot 200 pre-upgrade`).

---

## 🔗 Related Documentation & Context

- [Cheat Sheet: Proxmox VE](./proxmox-cheatsheet.md)
- [Architecture: K3s in Proxmox LXC & AMD GPU](../containers/k3s-in-lxc-amd-gpu-explanation.md)
- [Cheat Sheet: OpenTofu](../tools/opentofu-cheatsheet.md)
