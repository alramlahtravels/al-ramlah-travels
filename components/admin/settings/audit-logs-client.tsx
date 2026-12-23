"use client"

import * as React from "react"
import { Code2, ShieldCheck } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DataTable,
  DataTableColumnHeader,
  createDataTableColumnHelper,
  type DataTableColumnDef,
} from "@/components/ui/data-table"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"

export interface AuditLogRow {
  id: string
  actorId: string | null
  actorRole: string | null
  action: string
  entityType: string
  entityId: string | null
  beforeJson: Record<string, unknown> | null
  afterJson: Record<string, unknown> | null
  ipHash: string | null
  requestId: string | null
  createdAt: string
}

interface AuditLogsClientProps {
  logs: AuditLogRow[]
}

const columnHelper = createDataTableColumnHelper<AuditLogRow>()

function formatPktTimestamp(iso: string): string {
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return iso
  return `${dt.toLocaleString("en-PK", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Karachi",
  })} PKT`
}

function formatJsonPreview(value: Record<string, unknown> | null): string {
  if (!value) return "null"
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

export function AuditLogsClient({ logs }: AuditLogsClientProps) {
  const columns = React.useMemo<DataTableColumnDef<AuditLogRow>[]>(() => {
    return [
      columnHelper.accessor((row): unknown => new Date(row.createdAt).getTime(), {
        id: "createdAt",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Timestamp (PKT)" />
        ),
        cell: (info) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {formatPktTimestamp(info.row.original.createdAt)}
          </span>
        ),
      }),
      columnHelper.accessor((row): unknown => row.action, {
        id: "action",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Action" />
        ),
        cell: (info) => (
          <Badge
            variant="outline"
            className="border-primary/25 bg-primary/5 font-mono text-[11px] font-semibold text-primary"
          >
            {info.row.original.action}
          </Badge>
        ),
      }),
      columnHelper.accessor(
        (row): unknown => `${row.entityType} ${row.entityId ?? ""}`,
        {
          id: "entityType",
          header: ({ column }) => (
            <DataTableColumnHeader column={column} title="Entity" />
          ),
          filterFn: (row, _columnId, filterValue) => {
            if (!filterValue) return true
            return row.original.entityType === filterValue
          },
          cell: (info) => {
            const row = info.row.original
            return (
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-semibold text-foreground">
                  {row.entityType}
                </span>
                {row.entityId && (
                  <span className="max-w-[180px] truncate font-mono text-[11px] text-muted-foreground">
                    {row.entityId}
                  </span>
                )}
              </div>
            )
          },
        }
      ),
      columnHelper.accessor((row): unknown => row.actorRole ?? "system", {
        id: "actorRole",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Actor Role" />
        ),
        filterFn: (row, _columnId, filterValue) => {
          if (!filterValue) return true
          return (row.original.actorRole ?? "system") === filterValue
        },
        cell: (info) => {
          const row = info.row.original
          const role = row.actorRole ?? "system"
          return (
            <div className="flex flex-col gap-0.5">
              <Badge
                variant="outline"
                className={
                  role === "super_admin"
                    ? "w-fit border-status-warning-border bg-status-warning-bg text-[10px] font-semibold text-status-warning"
                    : "w-fit border-border bg-secondary text-[10px] font-medium text-foreground"
                }
              >
                {role}
              </Badge>
              {row.actorId && (
                <span className="max-w-[140px] truncate font-mono text-[10px] text-muted-foreground">
                  {row.actorId}
                </span>
              )}
            </div>
          )
        },
      }),
      columnHelper.accessor((row): unknown => row.requestId ?? "", {
        id: "requestId",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Request ID" />
        ),
        cell: (info) => (
          <span className="block max-w-[150px] truncate font-mono text-[11px] text-muted-foreground">
            {info.row.original.requestId || "-"}
          </span>
        ),
      }),
      columnHelper.display({
        id: "payload",
        header: () => <div className="text-right">Details</div>,
        enableSorting: false,
        enableHiding: false,
        cell: (info) => {
          const row = info.row.original
          const hasPayload = Boolean(
            row.beforeJson || row.afterJson || row.ipHash
          )
          if (!hasPayload) {
            return (
              <div className="text-right text-xs text-muted-foreground">-</div>
            )
          }
          return (
            <div className="flex justify-end">
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      className="cursor-pointer gap-1 text-[11px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    />
                  }
                >
                  <Code2 className="size-3" aria-hidden="true" />
                  <span>Inspect JSON</span>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-96 max-w-[90vw] p-3">
                  <PopoverHeader className="border-b border-border pb-2">
                    <PopoverTitle className="font-mono text-xs font-bold">
                      {row.action}
                    </PopoverTitle>
                    <PopoverDescription className="font-mono text-[11px]">
                      {row.entityType}
                      {row.entityId ? ` · ${row.entityId}` : ""}
                    </PopoverDescription>
                  </PopoverHeader>
                  <div className="max-h-72 space-y-2.5 overflow-y-auto pt-1 text-[11px]">
                    {row.ipHash && (
                      <div className="rounded bg-secondary/50 px-2 py-1 text-[11px] text-muted-foreground">
                        IP Hash:{" "}
                        <span className="font-mono text-foreground">
                          {row.ipHash}
                        </span>
                      </div>
                    )}
                    {row.beforeJson && (
                      <div className="space-y-1">
                        <span className="block text-[11px] font-semibold text-muted-foreground">
                          Before snapshot
                        </span>
                        <pre className="overflow-x-auto rounded-md border border-border bg-muted/40 p-2 font-mono text-[10px] text-foreground">
                          {formatJsonPreview(row.beforeJson)}
                        </pre>
                      </div>
                    )}
                    {row.afterJson && (
                      <div className="space-y-1">
                        <span className="block text-[11px] font-semibold text-muted-foreground">
                          After snapshot
                        </span>
                        <pre className="overflow-x-auto rounded-md border border-border bg-muted/40 p-2 font-mono text-[10px] text-foreground">
                          {formatJsonPreview(row.afterJson)}
                        </pre>
                      </div>
                    )}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          )
        },
      }),
    ]
  }, [])

  const entityOptions = React.useMemo(() => {
    const distinct = Array.from(new Set(logs.map((l) => l.entityType))).sort()
    return distinct.map((value) => ({ value, label: value }))
  }, [logs])

  const roleOptions = React.useMemo(() => {
    const distinct = Array.from(
      new Set(logs.map((l) => l.actorRole ?? "system"))
    ).sort()
    return distinct.map((value) => ({ value, label: value }))
  }, [logs])

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
            <span>Immutable Security &amp; Financial Audit Trail</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Server-paginated append-only audit log entries (50 per page)
            covering approvals, payments, wholesale markups, and RBAC changes.
          </p>
        </div>
        <Badge
          variant="outline"
          className="w-fit border-gold-border bg-accent/40 text-[11px] font-semibold text-gold-text tabular-nums"
        >
          <span className="font-mono font-bold">{logs.length}</span> Events
          Loaded
        </Badge>
      </div>

      <DataTable
        data={logs}
        columns={columns}
        getRowId={(row) => row.id}
        searchPlaceholder="Search action, entity ID, role, or request ID…"
        defaultPageSize={20}
        pageSizeOptions={[20, 50, 100]}
        initialSorting={[{ id: "createdAt", desc: true }]}
        facetFilters={[
          ...(entityOptions.length > 0
            ? [
                {
                  columnId: "entityType",
                  label: "Entity",
                  allLabel: "All Entities",
                  options: entityOptions,
                },
              ]
            : []),
          ...(roleOptions.length > 0
            ? [
                {
                  columnId: "actorRole",
                  label: "Actor Role",
                  allLabel: "All Roles",
                  options: roleOptions,
                },
              ]
            : []),
        ]}
        emptyTitle="No Audit Logs Recorded"
        emptyDescription="Administrative mutations, pricing approvals, and RBAC changes appear here chronologically."
      />
    </div>
  )
}
