# Argo CD GitOps

Argo CD watches the `main` branch of this repo and reconciles whatever lives
under `k8s/` into the `jxbidding` namespace on DOKS. The GitHub Actions
deploy workflow (`.github/workflows/k8s-deploy.yml`) still builds and pushes
images and bumps the `Deployment` image tags directly; once Argo CD is in
place you can switch to image-updater + tag commit so the pipeline never
touches the cluster.

## One-time install

```bash
# 1. Install Argo CD into its own namespace
kubectl create namespace argocd
kubectl apply -n argocd \
  -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml

# 2. Wait for the server, then grab the bootstrap admin password
kubectl -n argocd rollout status deploy/argocd-server
kubectl -n argocd get secret argocd-initial-admin-secret \
  -o jsonpath='{.data.password}' | base64 -d ; echo

# 3. (Recommended) expose via the existing ingress controller
kubectl apply -f argocd/ingress.yaml

# 4. Apply the AppProject and Applications from this folder
kubectl apply -f argocd/projects/jxbidding-project.yaml
kubectl apply -f argocd/applications/jxbidding-production.yaml
```

## Rotating the admin password

After the first login, set a real password and delete the bootstrap secret:

```bash
argocd account update-password
kubectl -n argocd delete secret argocd-initial-admin-secret
```

## Adding a new environment

Copy `applications/jxbidding-production.yaml`, change `metadata.name`,
`spec.source.path` (point at the new overlay), and
`spec.destination.namespace`. Commit, push, done.
