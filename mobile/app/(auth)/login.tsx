import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import Colors from '@/constants/colors';

export default function LoginScreen() {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);

  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const digits = Array.from({ length: 8 }, (_, index) => code[index] ?? '');

  const handleLogin = async () => {
    const normalizedCode = code.replace(/\D/g, '').slice(0, 8);

    if (!/^\d{8}$/.test(normalizedCode)) {
      setError('Enter a valid 8-digit access code');
      return;
    }

    setError('');
    setLoading(true);
    try {
      await login(normalizedCode);
      router.replace('/(tabs)/dashboard');
    } catch (err: any) {
      setError(err?.message ?? 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.glowTop} />
      <View style={styles.glowBottom} />
      <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.heroTopRow}>
            <View style={styles.logoWrap}>
              <Ionicons name="car-sport" size={28} color={Colors.background} />
            </View>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>Live auction desk</Text>
            </View>
          </View>

          <View style={styles.heroCopy}>
            <Text style={styles.appName}>JXBidding</Text>
            <Text style={styles.tagline}>Broker and customer access</Text>
            <Text style={styles.heroDesc}>
              Enter your assigned access code to track lanes, place bids, and handle post-sale work from one mobile desk.
            </Text>
          </View>

          <View style={styles.heroMetrics}>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>Access</Text>
              <Text style={styles.metricValue}>8 digits</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>Mode</Text>
              <Text style={styles.metricValue}>Secure</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>Desk</Text>
              <Text style={styles.metricValue}>Mobile</Text>
            </View>
          </View>
        </View>

        <View style={styles.formCard}>
          <View style={styles.formHeader}>
            <View>
              <Text style={styles.formTitle}>Access your desk</Text>
              <Text style={styles.formSubtitle}>Use the 8-digit code assigned to your broker or customer account.</Text>
            </View>
            <View style={styles.formHeaderIcon}>
              <Ionicons name="key-outline" size={18} color={Colors.highlightSoft} />
            </View>
          </View>

          <View style={styles.field}>
            <View style={styles.codePreviewRow}>
              {digits.map((digit, index) => (
                <View key={index} style={[styles.codePreviewCell, digit && styles.codePreviewCellFilled]}>
                  <Text style={[styles.codePreviewText, !digit && styles.codePreviewDot]}>
                    {digit || '·'}
                  </Text>
                </View>
              ))}
            </View>

            <TextInput
              style={styles.input}
              value={code}
              onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 8))}
              placeholder="Enter 8-digit code"
              placeholderTextColor={Colors.textMuted}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={8}
              returnKeyType="done"
              onSubmitEditing={() => { void handleLogin(); }}
            />
            <View style={styles.helperRow}>
              <View style={styles.helperPill}>
                <Text style={styles.helperPillText}>{code.length}/8 digits</Text>
              </View>
              <Text style={styles.helper}>{API_BASE_URL}</Text>
            </View>
          </View>

          {error ? (
            <View style={styles.errorCard}>
              <Ionicons name="alert-circle-outline" size={16} color={Colors.danger} />
              <Text style={styles.error}>{error}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.btn, (loading || code.length !== 8) && styles.btnDisabled]}
            onPress={() => { void handleLogin(); }}
            disabled={loading || code.length !== 8}
            activeOpacity={0.82}
          >
            {loading ? (
              <ActivityIndicator color={Colors.background} />
            ) : (
              <>
                <Ionicons name="log-in-outline" size={18} color={Colors.background} />
                <Text style={styles.btnText}>Enter Broker Desk</Text>
              </>
            )}
          </TouchableOpacity>

          <View style={styles.supportCard}>
            <Ionicons name="shield-checkmark-outline" size={16} color={Colors.highlightSoft} />
            <Text style={styles.supportText}>Contact your broker administrator if you need a fresh access code.</Text>
          </View>
        </View>

        <Text style={styles.footerNote}>
          Secure access is required before lanes, bids, and invoices can be loaded.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  glowTop: {
    position: 'absolute',
    top: -88,
    right: -40,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: Colors.highlightSoftLight,
    opacity: 0.45,
  },
  glowBottom: {
    position: 'absolute',
    bottom: 32,
    left: -72,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: Colors.primaryLight,
    opacity: 0.18,
  },
  inner: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48,
    gap: 24,
  },
  // ── Hero ──────────────────────────────────────────────
  hero: {
    backgroundColor: Colors.card,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    gap: 18,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 0.24,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  logoWrap: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: Colors.highlightSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBadge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  heroBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.highlightSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  heroCopy: {
    gap: 8,
  },
  appName: {
    fontSize: 33,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 13,
    color: Colors.highlightSoft,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  heroDesc: {
    fontSize: 14,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  heroMetrics: {
    flexDirection: 'row',
    gap: 10,
  },
  metricCard: {
    flex: 1,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 4,
  },
  metricLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.highlightSoft,
  },
  formCard: {
    backgroundColor: Colors.card,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 24,
    gap: 20,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 0.24,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  formHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  formHeaderIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  formSubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  field: {
    gap: 12,
  },
  codePreviewRow: {
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
  },
  codePreviewCell: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 44,
  },
  codePreviewCellFilled: {
    borderColor: Colors.highlightSoft,
    backgroundColor: Colors.highlightSoftLight,
  },
  codePreviewText: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  codePreviewDot: {
    color: Colors.textMuted,
    fontSize: 22,
  },
  input: {
    backgroundColor: Colors.inputBg,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 18,
    color: Colors.textPrimary,
    textAlign: 'center',
    letterSpacing: 6,
    fontWeight: '700',
  },
  helperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  helperPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  helperPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.highlightSoft,
  },
  helper: {
    fontSize: 11,
    color: Colors.textMuted,
    flexShrink: 1,
    textAlign: 'right',
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    backgroundColor: Colors.dangerLight,
    borderWidth: 1,
    borderColor: Colors.danger,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  error: {
    flex: 1,
    fontSize: 13,
    color: Colors.danger,
    fontWeight: '500',
  },
  btn: {
    backgroundColor: Colors.highlightSoft,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  btnText: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.background,
  },
  supportCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  supportText: {
    flex: 1,
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  footerNote: {
    fontSize: 12,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
});

