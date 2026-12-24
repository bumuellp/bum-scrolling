---
title: K3s Traefik & Cert-Manager Wildcard TLS Runbook
description: Operational runbook for configuring K3s packaged Traefik via HelmChartConfig, deploying cert-manager DNS-01 webhooks via HelmChart CRDs, and sharing wildcard TLS across namespaces with TLSStore.
sidebar:
  label: "Traefik & Cert-Manager"
  order: 52
  badge:
    text: "Runbook"
    variant: "success"
---

> 🔗 **Related**: [Architecture: K3s Host Networking & MTU](./k8s-networking-explanation.md) · [Runbook: K8s Manifest Validation](./k8s-manifest-validation-runbook.md) · [Runbook: SOPS, Age & Reloader](../security/sops-age-reloader-runbook.md)

This runbook documents key pitfalls when wiring K3s's packaged **Traefik** ingress controller with **cert-manager** DNS-01 wildcard certificates across multiple Kubernetes namespaces.

---

## 📋 Prerequisites

- [ ] K3s cluster running with **Traefik enabled** (do **not** pass `--disable=traefik` if you configure Traefik via `HelmChartConfig`) and `--disable=servicelb` when using `hostPort` 80/443.
- [ ] DNS provider API credentials stored as a Kubernetes `Secret` in `cert-manager` (default `ClusterIssuer` namespace) or `kube-system` when `clusterResourceNamespace: kube-system` is configured.

---

## 🛠️ Step 1: Customize K3s Traefik via `HelmChartConfig`

K3s's built-in Helm controller automatically applies `HelmChartConfig` manifests placed in `kube-system`. Pin Traefik to edge worker nodes (`hostPort` 80/443, `service.spec.type: ClusterIP` to avoid `svclb` port conflicts):

```yaml
apiVersion: helm.cattle.io/v1
kind: HelmChartConfig
metadata:
  name: traefik
  namespace: kube-system
spec:
  valuesContent: |-
    deployment:
      kind: DaemonSet
    nodeSelector:
      node-role.kubernetes.io/edge: "true"
    tolerations:
      - key: "node-role.kubernetes.io/edge"
        operator: "Exists"
        effect: "NoSchedule"
    service:
      spec:
        type: ClusterIP
    ports:
      web:
        hostPort: 80
        http:
          redirections:
            entryPoint:
              to: websecure
              scheme: https
              permanent: true
      websecure:
        hostPort: 443
        http:
          tls:
            enabled: true
```

The `nodeSelector` needs a matching label on every edge node. Kubelet rejects `node-role.kubernetes.io/*` in `--node-label`, so add it through the API after the node has joined:

```bash
kubectl label node <edge-node> node-role.kubernetes.io/edge=true
```

> [!CAUTION]
> **Never combine `--disable=traefik` with `HelmChartConfig`**: When Traefik is disabled at K3s install time, K3s never creates the underlying `traefik` `HelmChart`, so `HelmChartConfig` is silently ignored.

---

## 🔐 Step 2: Install `cert-manager` & DNS-01 Webhook Declaratively

Declare `cert-manager` and your DNS-01 webhook as K3s `HelmChart` resources so CRDs exist before applying `ClusterIssuer` and `Certificate` manifests:

```yaml
apiVersion: helm.cattle.io/v1
kind: HelmChart
metadata:
  name: cert-manager
  namespace: kube-system
spec:
  repo: https://charts.jetstack.io
  chart: cert-manager
  targetNamespace: cert-manager
  createNamespace: true
  valuesContent: |-
    crds:
      enabled: true
    clusterResourceNamespace: kube-system
```

---

## 🌐 Step 3: Share One Wildcard TLS Secret Across Namespaces (`TLSStore`)

Traefik `IngressRoute` resources can only reference a TLS `Secret` in their **own** namespace. Instead of duplicating the wildcard certificate secret into every workload namespace:

1. Issue the wildcard `Certificate` once in `kube-system` (e.g., `wildcard-example-tls`).
2. Create a default `TLSStore` in `kube-system`:

   ```yaml
   apiVersion: traefik.io/v1alpha1
   kind: TLSStore
   metadata:
     name: default
     namespace: kube-system
   spec:
     defaultCertificate:
       secretName: wildcard-example-tls
   ```

3. Set `tls: {}` on every `IngressRoute` in any namespace — Traefik automatically serves the default wildcard certificate:

   ```yaml
   apiVersion: traefik.io/v1alpha1
   kind: IngressRoute
   metadata:
     name: webui
     namespace: apps
   spec:
     entryPoints: [websecure]
     routes:
       - match: Host(`app.example.com`)
         kind: Rule
         services:
           - name: webui
             port: 8080
     tls: {}
   ```

---

## ✅ Verification

```bash
kubectl get certificate -A
kubectl get ingressroute -A
curl -Iv https://app.example.com/health
```

---

## 🔗 Related Documentation & Context

- [Architecture: K3s Host Networking & MTU](./k8s-networking-explanation.md)
- [Runbook: K8s Manifest Validation](./k8s-manifest-validation-runbook.md)
- [Runbook: SOPS, Age & Reloader](../security/sops-age-reloader-runbook.md)
