"""E2E test for tenant storage onboarding lifecycle (OSAC-77).

Validates the full storage provisioning lifecycle managed by the Storage Controller:
Stage 1 (StorageBackendReady) -> Stage 2 (ClusterStorageReady) -> ordered teardown.

Requires: storage controller enabled, AAP templates configured, storage backend
reachable (real VAST or mock VMS server).
"""

from __future__ import annotations

import re
import subprocess
from uuid import uuid4

from tests.e2e.core.grpc_client import PRIVATE_API, GRPCClient
from tests.e2e.core.helpers import wait_for_tenant_condition, wait_for_tenant_cr, wait_for_tenant_deletion
from tests.e2e.core.k8s_client import K8sClient
from tests.e2e.core.runner import poll_until, run
from tests.e2e.core.wait_kinds import WaitResourceKind


def test_tenant_storage_lifecycle(
    k8s_hub_client: K8sClient, private_grpc: GRPCClient, storage_config_namespace: str
) -> None:
    """Verify the full tenant storage onboarding and teardown lifecycle.

    Creates a Tenant through the API, waits for storage stages (StorageBackendReady
    and ClusterStorageReady), validates storage classes and hub secrets, then
    verifies ordered teardown including tenant secret cleanup.
    """
    tenant_name: str = f"test-storage-{uuid4().hex[:8]}"
    tenant_id = ""

    try:
        private_grpc.ensure_tenant(name=tenant_name)
        tenant_id = private_grpc.find_tenant_id(name=tenant_name)
        assert tenant_id, f"API-created tenant {tenant_name} has no ID"
        _verify_provisioning(
            k8s=k8s_hub_client, tenant_name=tenant_name, storage_config_namespace=storage_config_namespace
        )
    finally:
        # Resolve again if Create succeeded remotely but its response was lost.
        tenant_id = tenant_id or private_grpc.find_tenant_id(name=tenant_name)
        if tenant_id:
            private_grpc.call(service=f"{PRIVATE_API}.Tenants/Delete", data={"id": tenant_id})
            _verify_teardown(
                k8s=k8s_hub_client,
                grpc=private_grpc,
                tenant_name=tenant_name,
                tenant_id=tenant_id,
                storage_config_namespace=storage_config_namespace,
            )


def _verify_provisioning(*, k8s: K8sClient, tenant_name: str, storage_config_namespace: str) -> None:
    """Verify storage provisioning stages: finalizer, backend ready, and storage classes."""
    # --- Fulfillment projected the API-created Tenant into Kubernetes ---
    wait_for_tenant_cr(k8s=k8s, name=tenant_name)

    # --- Storage finalizer set (requires Phase=Ready first, then storage controller reconcile) ---
    poll_until(
        fn=lambda: "osac.openshift.io/storage" in k8s.get_tenant_finalizers(name=tenant_name, checked=False),
        until=lambda v: v is True,
        retries=30,
        delay=2,
        description=f"Storage finalizer on {tenant_name}",
        resource_kind=WaitResourceKind.TENANT,
        resource_id=tenant_name,
    )

    # --- Stage 1: StorageBackendReady ---
    wait_for_tenant_condition(k8s=k8s, name=tenant_name, condition_type="StorageBackendReady")

    hub_secret_count: int = k8s.count_secrets_by_tenant(tenant_name=tenant_name, namespace=storage_config_namespace)
    assert hub_secret_count >= 1, (
        f"Expected hub Secret for tenant {tenant_name} in {storage_config_namespace}, found {hub_secret_count}"
    )

    # --- Stage 2: ClusterStorageReady ---
    wait_for_tenant_condition(k8s=k8s, name=tenant_name, condition_type="ClusterStorageReady")

    namespace = k8s.get_json(resource="namespace", name=tenant_name)
    assert namespace.get("status", {}).get("phase") == "Active", f"Tenant namespace {tenant_name} is not Active"

    # --- status.storageClasses populated with name + tier ---
    resolved_scs: list[dict[str, str]] = k8s.get_tenant_storage_classes(name=tenant_name)
    assert len(resolved_scs) >= 1, f"Expected status.storageClasses populated, got {resolved_scs}"
    for sc in resolved_scs:
        assert sc.get("name"), f"Resolved SC missing name: {sc}"
        assert sc.get("tier"), f"Resolved SC missing tier: {sc}"

    # --- Resolved SCs reference real StorageClasses ---
    for sc in resolved_scs:
        assert k8s.is_present(resource="storageclass", name=sc["name"]), (
            f"status.storageClasses references non-existent SC: {sc['name']}"
        )

    # --- If per-tenant SCs exist, verify labels ---
    tenant_sc_names: list[str] = k8s.list_storage_class_names_by_tenant(tenant_name=tenant_name)
    for sc_name in tenant_sc_names:
        labels: dict[str, str] = k8s.get_storage_class_labels(name=sc_name)
        assert labels.get("osac.openshift.io/storage-tier"), (
            f"StorageClass {sc_name} missing osac.openshift.io/storage-tier label"
        )


def _verify_teardown(
    *, k8s: K8sClient, grpc: GRPCClient, tenant_name: str, tenant_id: str, storage_config_namespace: str
) -> None:
    """Verify automatic cleanup after API deletion, without forcing reconciliation."""
    # --- Tenant CR fully deleted (storage finalizer released = all cleanup done) ---
    wait_for_tenant_deletion(k8s=k8s, name=tenant_name)

    # Use checked reads: a failed query must not count as successful cleanup.
    label = f"osac.openshift.io/tenant={tenant_name}"
    remaining_secrets = run(
        *k8s.base_args(), "get", "secret", "-n", storage_config_namespace, "-l", label, "-o", "name"
    )
    assert not remaining_secrets, f"Tenant {tenant_name} still has Secrets in {storage_config_namespace}"
    remaining_scs = run(*k8s.base_args(), "get", "storageclass", "-l", label, "-o", "name")
    assert not remaining_scs, f"Tenant {tenant_name} still has StorageClasses"

    poll_until(
        fn=lambda: k8s.is_absent(resource="namespace", name=tenant_name),
        until=lambda absent: absent,
        retries=120,
        delay=5,
        description=f"Tenant namespace {tenant_name} deletion",
        resource_kind=WaitResourceKind.NAMESPACE,
        resource_id=tenant_name,
    )
    poll_until(
        fn=lambda: _tenant_api_absent(grpc=grpc, tenant_id=tenant_id),
        until=lambda absent: absent,
        retries=120,
        delay=5,
        description=f"API Tenant {tenant_id} deletion",
        resource_kind=WaitResourceKind.TENANT,
        resource_id=tenant_id,
    )


def _tenant_api_absent(*, grpc: GRPCClient, tenant_id: str) -> bool:
    """Only an explicit Get/NotFound proves the API tenant is gone."""
    try:
        grpc.call(service=f"{PRIVATE_API}.Tenants/Get", data={"id": tenant_id})
    except subprocess.CalledProcessError as exc:
        if re.search(r"Code:\s*NotFound\b", (exc.stdout or "") + (exc.stderr or "")):
            return True
        raise
    return False
