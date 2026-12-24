import React from 'react';
import { ScreenDialog } from './ConfirmDialog';

interface Props {
  visible: boolean;
  title: string;
  message: string;
  keepLabel: string;
  onKeep: () => void;
  onDiscard: () => void;
}

/** Asks before unfinished work is thrown away. */
export default function DiscardDialog({ visible, title, message, keepLabel, onKeep, onDiscard }: Props) {
  return (
    <ScreenDialog
      visible={visible}
      title={title}
      message={message}
      actions={[
        { label: keepLabel, variant: 'primary', onPress: onKeep },
        { label: 'Discard', variant: 'destructive', onPress: onDiscard },
      ]}
      onDismiss={onKeep}
    />
  );
}
