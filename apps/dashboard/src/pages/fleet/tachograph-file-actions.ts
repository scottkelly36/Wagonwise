import type { TachographFileRow } from '@wagonwise/contracts/tachograph';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as tachographApi from '../../api/tachograph';
import { useConfirm, useNotify } from '../../components/feedback-context';
import { base64ToBlob } from '../../lib/tachograph';
import { useStaffAuthStore } from '../../state/staff-auth-store';

/** What the tracker and a driver's history both list: the files held, to hand back as received or to delete. */
export const FILES_KEY = 'tachograph-files';
export const HISTORY_KEY = 'tachograph-history';

/** Saving a file exactly as it was received, and deleting one after asking. Whatever lists files is refreshed after a delete. */
export function useTachographFileActions(companyId: string | undefined) {
  const withAccessToken = useStaffAuthStore((s) => s.withAccessToken);
  const queryClient = useQueryClient();
  const notify = useNotify();
  const ask = useConfirm();

  const download = useMutation({
    mutationFn: (file: TachographFileRow) =>
      withAccessToken((token) =>
        tachographApi.getTachographFile(token, companyId as string, file.id),
      ).then((got) => {
        const url = URL.createObjectURL(base64ToBlob(got.dataBase64));
        const link = document.createElement('a');
        link.href = url;
        link.download = got.fileName;
        link.click();
        URL.revokeObjectURL(url);
      }),
  });
  const remove = useMutation({
    mutationFn: (file: TachographFileRow) =>
      withAccessToken((token) =>
        tachographApi.deleteTachographFile(token, companyId as string, file.id),
      ),
    onSuccess: () => {
      notify('File deleted');
      void queryClient.invalidateQueries({ queryKey: [FILES_KEY, companyId] });
      void queryClient.invalidateQueries({ queryKey: [HISTORY_KEY, companyId] });
    },
  });
  const confirmRemove = (file: TachographFileRow) =>
    void ask({
      message: `Delete ${file.fileName}? You may need to produce this record for 12 months, and it cannot be got back.`,
      confirmLabel: 'Delete file',
    }).then((ok) => {
      if (ok) remove.mutate(file);
    });

  return { download, remove, confirmRemove };
}
