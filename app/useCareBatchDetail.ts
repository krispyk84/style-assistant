import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { db } from '@/lib/db/client';
import { closetService } from '@/services/closet';
import { getCareTasksByBatch, type CareTaskRow } from '@/lib/db/repositories/care-tasks.repository';
import type { ProfessionalCareBatchRow } from '@/lib/db/repositories/professional-care-batches.repository';
import { getBatch, completeCareTask, correctAssumedReturn } from '@/lib/garment-care/care-service';
import type { ClosetItem } from '@/types/closet';

export type CareBatchTaskRow = { task: CareTaskRow; item: ClosetItem | null };

/** Project Rotation Package 5, Workstream C — active batch detail (§9/§10). */
export function useCareBatchDetail(batchId: string | undefined) {
  const [isLoading, setIsLoading] = useState(true);
  const [batch, setBatch] = useState<ProfessionalCareBatchRow | null>(null);
  const [taskRows, setTaskRows] = useState<CareBatchTaskRow[]>([]);

  const load = useCallback(() => {
    if (!batchId) {
      setIsLoading(false);
      return;
    }
    let isMounted = true;
    void (async () => {
      setIsLoading(true);
      const [currentBatch, tasks, itemsResponse] = await Promise.all([getBatch(batchId, db), getCareTasksByBatch(batchId, db), closetService.getItems()]);
      const itemsById = new Map((itemsResponse.success && itemsResponse.data ? itemsResponse.data.items : []).map((i) => [i.id, i]));
      const rows = tasks.filter((t) => t.status !== 'cancelled').map((task) => ({ task, item: itemsById.get(task.closetItemId) ?? null }));
      if (isMounted) {
        setBatch(currentBatch);
        setTaskRows(rows);
        setIsLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [batchId]);

  useFocusEffect(load);

  /** "All N items back" — flips every outstanding task to done in one action. */
  async function markAllReturned() {
    for (const row of taskRows) {
      if (row.task.status !== 'done') await completeCareTask(row.task.id, db);
    }
    load();
  }

  /** "Some items back" — the caller passes exactly which task ids are confirmed returned. */
  async function markSomeReturned(taskIds: string[]) {
    for (const id of taskIds) await completeCareTask(id, db);
    load();
  }

  async function correctReturn(correction: { confirmedReturnDate: string } | { stillOutstanding: true }) {
    if (!batchId) return;
    await correctAssumedReturn(batchId, correction, db);
    load();
  }

  return { isLoading, batch, taskRows, markAllReturned, markSomeReturned, correctReturn, refresh: load };
}
