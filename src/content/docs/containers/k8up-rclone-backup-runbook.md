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

## 📋 Prerequisites

- [ ] K8up operator and `rclone serve restic` bridge deployed in the cluster.
- [ ] Backup encryption keys and remote storage credentials provisioned via Kubernetes `Secret`.

---

## 🏗️ Double-Layer Zero-Knowledge Architecture

```mermaid
flowchart LR
    PVC["Annotated PVCs<br>(k8up.io/backup=true)"] -->|PreBackupPod SQLite .dump| WORKER["K8up Backup Worker<br>(Restic AES-256-CTR)"]
    WORKER -->|Encrypted chunks| RCLONE["Rclone Bridge<br>(rclone serve restic)"]
    RCLONE -->|Rclone crypt: XSalsa20-Poly1305<br>+ AES-256 EME filename scrambling| CLOUD["Remote Cloud Storage"]
```

- **Layer 1 (Restic via K8up)**: Encrypts PVC data (AES-256-CTR + Poly1305 MAC) and verifies chunk integrity before leaving the pod.
- **Layer 2 (Rclone `crypt`)**: Re-encrypts chunks with NaCl SecretBox (XSalsa20 + Poly1305) and scrambles filenames/directories with AES-256 (EME mode).

---

## 📋 Step 1: Select PVCs & Hot SQLite Hooks

By default, K8up backs up **every** bound `ReadWriteOnce` or `ReadWriteMany` PVC in the namespace; annotate a PVC with `k8up.io/backup: "false"` to exclude it. To make backups opt-in, set `BACKUP_SKIP_WITHOUT_ANNOTATION=true` on the operator and annotate each PVC you want to include:

```yaml
metadata:
  name: app-data-pvc
  annotations:
    k8up.io/backup: "true"
```

For workloads writing to SQLite databases (such as Authelia or Open WebUI), define a `PreBackupPod` that executes an atomic `.dump` checkpoint before Restic snapshots the volume, preventing locked or half-flushed database files.

---

## ⚡ Step 2: Ad-Hoc Backup & Monitoring

In K8up, `Schedule` resources run on cron; to trigger an immediate ad-hoc backup, create a standalone `Backup` (`k8up.io/v1`) resource in the workload's namespace. K8up's global backend defaults only cover S3, so the Rclone REST bridge must be set in `spec.backend` (adjust the example URL and `Secret` to your deployment):

```yaml
apiVersion: k8up.io/v1
kind: Backup
metadata:
  name: manual-security-backup
  namespace: security
spec:
  failedJobsHistoryLimit: 2
  successfulJobsHistoryLimit: 2
  backend:
    repoPasswordSecretRef:
      name: restic-repo
      key: password
    rest:
      url: http://rclone-bridge.backup.svc.cluster.local:8080/security
```

```bash
# Monitor active schedules, backups, integrity checks, prunes, and restores
kubectl get schedules,backups,checks,prunes,restores -A
```

---

## 🔄 Step 3: Declarative Disaster Recovery (`Restore`)

1. **Scale down** the target workload so no process writes to the PVC during restore:

   ```bash
   kubectl scale deployment/app -n apps --replicas=0
   ```

2. **Apply** a `Restore` custom resource pointing at the same repository as the backup:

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
     backend:
       repoPasswordSecretRef:
         name: restic-repo
         key: password
       rest:
         url: http://rclone-bridge.backup.svc.cluster.local:8080/apps
   ```

3. **Wait, scale back up, and verify**:

   ```bash
   kubectl get restore -n apps -w
   kubectl scale deployment/app -n apps --replicas=1
   kubectl rollout status deployment/app -n apps --timeout=180s
   ```

---

## 🔗 Related Documentation & Context

- [Runbook: SOPS, Age & Reloader](../security/sops-age-reloader-runbook.md)
- [Cheat Sheet: Kubernetes](./kubernetes-cheatsheet.md)
- [Runbook: K8s Manifest Validation](./k8s-manifest-validation-runbook.md)
