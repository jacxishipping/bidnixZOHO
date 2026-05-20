# Velero backups to DigitalOcean Spaces

Velero snapshots every Kubernetes resource (plus optional volume data via
restic / Kopia) into an S3-compatible bucket. We point it at DO Spaces.

## Prerequisites

1. **Spaces bucket** in the same region as the cluster, e.g. `jxbidding-velero`
   in `fra1`.
2. **Spaces access key + secret** with read/write on that bucket. Store as:

   ```bash
   cat > /tmp/credentials-velero <<EOF
   [default]
   aws_access_key_id = <SPACES_KEY>
   aws_secret_access_key = <SPACES_SECRET>
   EOF
   ```

3. `velero` CLI installed locally
   ([releases](https://github.com/vmware-tanzu/velero/releases)).

## One-time install

```bash
velero install \
  --provider aws \
  --plugins velero/velero-plugin-for-aws:v1.10.0 \
  --bucket jxbidding-velero \
  --backup-location-config \
      region=fra1,s3ForcePathStyle=true,s3Url=https://fra1.digitaloceanspaces.com \
  --secret-file /tmp/credentials-velero \
  --use-node-agent \
  --uploader-type kopia \
  --default-volumes-to-fs-backup

# DigitalOcean block-storage CSI snapshots are NOT used (DO does not
# implement the snapshot API). Volume data is captured by Kopia
# via the node-agent (`--use-node-agent`).
```

After install, apply the daily schedule that lives next to this file:

```bash
kubectl apply -f k8s/velero/schedule.yaml
```

## Verifying

```bash
velero backup get                      # list backups
velero backup describe jxbidding-daily-<date> --details
velero backup logs    jxbidding-daily-<date>

# Trigger an out-of-schedule backup right now:
velero backup create manual-$(date +%Y%m%d-%H%M%S) \
  --include-namespaces jxbidding
```

## Restoring

```bash
# Full namespace restore (creates resources fresh):
velero restore create --from-backup jxbidding-daily-<date>

# Restore into a different namespace (e.g. for staging recovery):
velero restore create --from-backup jxbidding-daily-<date> \
  --namespace-mappings jxbidding:jxbidding-staging
```

## Rotation policy

`schedule.yaml` keeps **30 days** of daily backups (`ttl: 720h`).
Adjust there if storage cost becomes a concern.
