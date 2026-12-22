import React from 'react';
import { Modal, View } from 'react-native';
import ConfirmDialog from './ConfirmDialog';

interface Props {
  visible: boolean;
  title: string;
  message: string;
  keepLabel: string;
  onKeep: () => void;
  onDiscard: () => void;
}

/** Asks before unfinished work is thrown away. Covers the whole screen, tab bar included. */
export default function DiscardDialog({ visible, title, message, keepLabel, onKeep, onDiscard }: Props) {
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onKeep} aria-label={title}>
      <View style={{ flex: 1 }}>
        <ConfirmDialog
          visible={visible}
          title={title}
          message={message}
          actions={[
            { label: keepLabel, variant: 'primary', onPress: onKeep },
            { label: 'Discard', variant: 'destructive', onPress: onDiscard },
          ]}
          onDismiss={onKeep}
        />
      </View>
    </Modal>
  );
}
