---
title: K8up & Rclone Zero-Knowledge PVC Backup Runbook
description: Operational runbook for automated, double-encrypted Kubernetes PVC backups using the K8up operator, atomic SQLite PreBackupPod hooks, and an Rclone crypt bridge.
sidebar:
  label: "K8up & Rclone Backups"
  order: 55
  badge:
    text: "Runbook"
    variant: "success"
---

> 🔗 **Related**: [Runbook: SOPS, Age & Reloader](../security/sops-age-reloader-runbook.md) · [Cheat Sheet: Kubernetes](./kubernetes-cheatsheet.md) · [Runbook: K8s Manifest Validation](./k8s-manifest-validation-runbook.md)

This runbook describes how to run automated, zero-knowledge Kubernetes `PersistentVolumeClaim` (PVC) backups using **K8up** (Restic) paired with an **Rclone `crypt` bridge** (`rclone serve restic`) to cloud object/drive storage.

---

## 🏗️ Double-Layer Zero-Knowledge Architecture

```mermaid
flowchart LR
    PVC["Annotated PVCs\n(k8up.io/backup=true)"] -->|PreBackupPod SQLite .dump| WORKER["K8up Backup Worker\n(Restic AES-256-CTR)"]
    WORKER -->|Encrypted chunks| RCLONE["Rclone Bridge\n(rclone serve restic)"]
    RCLONE -->|Rclone crypt AES-256-GCM\n+ filename scrambling| CLOUD["Remote Cloud Storage"]
```

- **Layer 1 (Restic via K8up)**: Encrypts PVC data and verifies chunk integrity before leaving the pod.
- **Layer 2 (Rclone `crypt`)**: Re-encrypts chunks and scrambles file/directory names so the remote storage provider sees only opaque data.

---

## 📋 Step 1: Opt-In PVCs & Hot SQLite Hooks

Annotate any `PersistentVolumeClaim` to include it in scheduled backups:

```yaml
metadata:
  name: app-data-pvc
  annotations:
    k8up.io/backup: "true"
```

For workloads writing to SQLite databases (such as Authelia or Open WebUI), define a `PreBackupPod` that executes an atomic `.dump` checkpoint before Restic snapshots the volume, preventing locked or half-flushed database files.

---

## ⚡ Step 2: Operational Commands

```bash
# Trigger an immediate ad-hoc backup for a namespace schedule
kubectl annotate schedule/security-backup-schedule -n security k8up.io/backup=now --overwrite

# Monitor active schedules, backups, integrity checks, prunes, and restores
kubectl get schedules,backups,checks,prunes,restores -A
```

---

## 🔄 Step 3: Declarative Disaster Recovery (`Restore`)

1. **Scale down** the target workload so no process writes to the PVC during restore:
   ```bash
   kubectl scale deployment/app -n apps --replicas=0
   ```
2. **Apply** a `Restore` custom resource:
   ```yaml
   apiVersion: k8up.io/v1
   kind: Restore
   metadata:
     name: restore-app-data
     namespace: apps
   spec:
     restoreMethod:
       folder:
         claimName: app-data-pvc
   ```
3. **Wait & scale back up**:
   ```bash
   kubectl get restore -n apps -w
   kubectl scale deployment/app -n apps --replicas=1
   ```

---

## 🔗 Related Documentation & Context

- [Runbook: SOPS, Age & Reloader](../security/sops-age-reloader-runbook.md)
- [Cheat Sheet: Kubernetes](./kubernetes-cheatsheet.md)
- [Runbook: K8s Manifest Validation](./k8s-manifest-validation-runbook.md)
