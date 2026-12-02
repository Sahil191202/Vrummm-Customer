import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { AlertTriangle } from 'lucide-react-native';
import { useTheme } from '../../theme/useTheme';
import { useTranslation } from '../../i18n';
import { formatPaise } from '../../utils/formatters';
import Dialog from '../ui/Dialog';

const CANCEL_REASONS = [
  'ride.cancelReasonPlans',
  'ride.cancelReasonWait',
  'ride.cancelReasonPickup',
];

export function CancelRideDialog({
  visible,
  cancellationFeePaise = 0,
  isSubmitting = false,
  onConfirm,
  onCancel,
}) {
  const { colors, typography, spacing, radius } = useTheme();
  const { t } = useTranslation();
  const [selectedReasonKey, setSelectedReasonKey] = useState(CANCEL_REASONS[0]);

  const hasFee = typeof cancellationFeePaise === 'number' && cancellationFeePaise > 0;

  return (
    <Dialog
      visible={visible}
      title={t('ride.cancelConfirmTitle')}
      description={t('ride.cancelConfirmDesc')}
      confirmLabel={isSubmitting ? t('common.submitting') : t('ride.confirmCancelAction')}
      cancelLabel={t('ride.keepRide')}
      confirmVariant="destructive"
      onConfirm={() => onConfirm(t(selectedReasonKey))}
      onCancel={onCancel}
    >
      {/* Server-provided cancellation fee notice */}
      <View
        style={[
          styles.feeBox,
          {
            backgroundColor: colors.surfaceRaised,
            borderColor: hasFee ? colors.error : colors.border,
            borderRadius: radius.md,
            padding: spacing[3],
            marginBottom: spacing[4],
          },
        ]}
      >
        <AlertTriangle size={18} color={hasFee ? colors.error : colors.warning} strokeWidth={2.2} />
        <View style={{ flex: 1, marginLeft: spacing[2] }}>
          <Text
            style={{
              color: colors.text,
              fontSize: typography.scale.bodyMedium.fontSize,
              fontWeight: typography.fontWeights.bold,
            }}
          >
            {hasFee
              ? `${t('ride.cancellationFeeLabel')}: ${formatPaise(cancellationFeePaise)}`
              : t('ride.freeCancellation')}
          </Text>
          <Text style={{ color: colors.textMutedHex, fontSize: typography.scale.bodySmall.fontSize, marginTop: 2 }}>
            {t('ride.serverFeeNotice')}
          </Text>
        </View>
      </View>

      {/* Reason pills */}
      <Text
        style={{
          color: colors.textMutedHex,
          fontSize: typography.scale.caption.fontSize,
          fontWeight: typography.fontWeights.bold,
          marginBottom: spacing[2],
        }}
      >
        {t('ride.selectCancelReason')}
      </Text>

      <View style={{ gap: spacing[2] }}>
        {CANCEL_REASONS.map((key) => {
          const active = selectedReasonKey === key;
          return (
            <Pressable
              key={key}
              onPress={() => setSelectedReasonKey(key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              style={[
                styles.reasonRow,
                {
                  backgroundColor: active ? colors.selectedRow : colors.input,
                  borderColor: active ? colors.primary : colors.border,
                  borderRadius: radius.md,
                  paddingHorizontal: spacing[3],
                },
              ]}
            >
              <Text
                style={{
                  color: colors.text,
                  fontSize: typography.scale.body.fontSize,
                  fontWeight: active ? typography.fontWeights.bold : typography.fontWeights.regular,
                }}
              >
                {t(key)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  feeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  reasonRow: {
    minHeight: 48,
    justifyContent: 'center',
    borderWidth: 1,
  },
});

export default CancelRideDialog;
