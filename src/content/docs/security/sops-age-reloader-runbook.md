---
title: SOPS, Age & Stakater Reloader Runbook
description: Operational runbook for encrypting Kubernetes Secrets in Git with Mozilla SOPS and age, automating rolling restarts via Reloader, and validating secret key references in CI.
sidebar:
  label: "SOPS, Age & Reloader"
  order: 40
  badge:
    text: "Runbook"
    variant: "success"
---

> 🔗 **Related**: [Runbook: K8s Manifest Validation](../containers/k8s-manifest-validation-runbook.md) · [Runbook: K8up & Rclone Backups](../containers/k8up-rclone-backup-runbook.md) · [Cheat Sheet: GitHub Actions](../tools/github-actions-cheatsheet.md)

This runbook covers GitOps secret encryption using **Mozilla SOPS** with **`age`**, automatic pod restarts on secret rotation via **Stakater Reloader**, and shift-left validation to catch missing secret keys before deployment.

---

## 📋 Prerequisites

- [ ] `sops` and `age` installed on your workstation.
- [ ] `age` private key stored securely offline and configured as `SOPS_AGE_KEY` in CI/CD.

---

## 🔐 Step 1: Configure `.sops.yaml` for Kubernetes Secrets

Encrypt only `data` and `stringData` fields on `.enc.yaml` files so Kubernetes metadata (`name`, `namespace`, `kind`) remains readable in Git diffs while keeping `.example.yaml` templates unencrypted:

```yaml
---
creation_rules:
  - path_regex: k8s/.*secrets.*\.enc\.ya?ml$
    encrypted_regex: "^(stringData|data)$"
    age: "age1xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
```

---

## ⚡ Step 2: Daily Encryption & Deployment Workflow

```bash
# Edit an encrypted secrets file in-place (decrypts to $EDITOR, re-encrypts on save)
sops k8s/overlays/production/secrets.enc.yaml

# Decrypt in-memory and apply directly to a cluster (never writes plaintext to disk)
sops -d k8s/overlays/production/secrets.enc.yaml | kubectl apply -f -
```

> [!IMPORTANT]
> **Protect your `age` private key** (`~/.config/sops/age/keys.txt`): store an offline backup and inject it into CI/CD solely as a masked secret (`SOPS_AGE_KEY`).

---

## 🔄 Step 3: Automatic Pod Restarts with Stakater Reloader

Kubernetes pods do not automatically restart when an `envFrom` or `secretKeyRef` `Secret` changes. Deploy **Stakater Reloader** with `--auto-reload-all=true` so any `Secret` or `ConfigMap` update triggers a zero-downtime rolling restart on consuming workloads.

- **Opt-out** for sensitive long-running jobs: `reloader.stakater.com/auto: "false"`
- **Target specific secrets**: `secret.reloader.stakater.com/reload: "app-secrets"`

---

## 🧪 Step 4: Shift-Left Secret Reference Validation & Verification

Prevent silent `CreateContainerConfigError` failures by running a `pytest` gate in pre-commit and CI that:

1. Renders `kustomize build k8s/overlays/production`.
2. Extracts every `secretKeyRef`, `secretRef`, and Secret volume reference.
3. Asserts every referenced secret name and key exists in `secrets.example.yaml` (and in `secrets.enc.yaml` when `SOPS_AGE_KEY` is present).

```bash
pytest tests/test_secret_references.py -v
```

---

## 🔗 Related Documentation & Context

- [Runbook: K8s Manifest Validation](../containers/k8s-manifest-validation-runbook.md)
- [Runbook: K8up & Rclone Backups](../containers/k8up-rclone-backup-runbook.md)
- [Cheat Sheet: GitHub Actions](../tools/github-actions-cheatsheet.md)
