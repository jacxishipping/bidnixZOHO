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
import { getDefaultMobileRouteForRole } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';
import Colors from '@/constants/colors';

type LoginMode = 'account' | 'access-code';

export default function LoginScreen() {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);

  const [mode, setMode] = useState<LoginMode>('account');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const digits = Array.from({ length: 8 }, (_, index) => code[index] ?? '');
  const normalizedCode = code.replace(/\D/g, '').slice(0, 8);
  const normalizedEmail = email.trim();
  const canSubmit = mode === 'access-code'
    ? normalizedCode.length === 8
    : normalizedEmail.length > 0 && password.length > 0;

  const handleLogin = async () => {
    if (mode === 'access-code') {
      if (!/^\d{8}$/.test(normalizedCode)) {
        setError('Enter a valid 8-digit access code');
        return;
      }
    } else {
      if (!normalizedEmail) {
        setError('Enter your dealer email address');
        return;
      }

      if (!password) {
        setError('Enter your password');
        return;
      }
    }

    setError('');
    setLoading(true);
    try {
      const user = await login(
        mode === 'access-code'
          ? { brokerCode: normalizedCode }
          : { email: normalizedEmail, password },
      );

      if (mode === 'account' && normalizedEmail !== email) {
        setEmail(normalizedEmail);
      }

      router.replace(getDefaultMobileRouteForRole(user.role));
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
              <Ionicons name="car-sport" size={26} color={Colors.textInverse} />
            </View>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>Mobile control center</Text>
            </View>
          </View>

          <View style={styles.heroCopy}>
            <Text style={styles.appName}>JXBidding</Text>
            <Text style={styles.tagline}>Same system, mobile-first flow</Text>
            <Text style={styles.heroDesc}>
              Use the same sign-in model as the web app with a lighter, quicker mobile flow: clear modes, calmer cards, and fewer heavy panels.
            </Text>
          </View>

          <View style={styles.heroMetrics}>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>Roles</Text>
              <Text style={styles.metricValue}>3</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>Modes</Text>
              <Text style={styles.metricValue}>2</Text>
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
              <Text style={styles.formSubtitle}>
                {mode === 'account'
                  ? 'Dealers sign in with the same email and password they use on the web.'
                  : 'Brokers and customers sign in with the same 8-digit code shared from the web workspace.'}
              </Text>
            </View>
            <View style={styles.formHeaderIcon}>
              <Ionicons name={mode === 'account' ? 'mail-outline' : 'key-outline'} size={18} color={Colors.highlightSoft} />
            </View>
          </View>

          <View style={styles.modeSwitch}>
            <TouchableOpacity
              style={[styles.modeChip, mode === 'account' && styles.modeChipActive]}
              onPress={() => {
                setMode('account');
                setError('');
              }}
              activeOpacity={0.82}
            >
              <Text style={[styles.modeChipText, mode === 'account' && styles.modeChipTextActive]}>Dealer Login</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeChip, mode === 'access-code' && styles.modeChipActive]}
              onPress={() => {
                setMode('access-code');
                setError('');
              }}
              activeOpacity={0.82}
            >
              <Text style={[styles.modeChipText, mode === 'access-code' && styles.modeChipTextActive]}>Broker / Customer Code</Text>
            </TouchableOpacity>
          </View>

          {mode === 'access-code' ? (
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
                  <Text style={styles.helperPillText}>{normalizedCode.length}/8 digits</Text>
                </View>
                <Text style={styles.helper}>{API_BASE_URL}</Text>
              </View>
            </View>
          ) : (
            <View style={styles.field}>
              <TextInput
                style={styles.accountInput}
                value={email}
                onChangeText={setEmail}
                placeholder="Dealer email"
                placeholderTextColor={Colors.textMuted}
                keyboardType="email-address"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
              />
              <TextInput
                style={styles.accountInputCompact}
                value={password}
                onChangeText={setPassword}
                placeholder="Password"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={() => { void handleLogin(); }}
              />
              <View style={styles.helperRow}>
                <View style={styles.helperPill}>
                  <Text style={styles.helperPillText}>Dealer account</Text>
                </View>
                <Text style={styles.helper}>{API_BASE_URL}</Text>
              </View>
            </View>
          )}

          {error ? (
            <View style={styles.errorCard}>
              <Ionicons name="alert-circle-outline" size={16} color={Colors.danger} />
              <Text style={styles.error}>{error}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.btn, (loading || !canSubmit) && styles.btnDisabled]}
            onPress={() => { void handleLogin(); }}
            disabled={loading || !canSubmit}
            activeOpacity={0.82}
          >
            {loading ? (
              <ActivityIndicator color={Colors.background} />
            ) : (
              <>
                <Ionicons name="log-in-outline" size={18} color={Colors.background} />
                <Text style={styles.btnText}>{mode === 'account' ? 'Enter Dealer Desk' : 'Enter Mobile Desk'}</Text>
              </>
            )}
          </TouchableOpacity>

          <View style={styles.supportCard}>
            <Ionicons name="shield-checkmark-outline" size={16} color={Colors.highlightSoft} />
            <Text style={styles.supportText}>
              {mode === 'account'
                ? 'Dealers use the same credentials as the web portal. Contact your administrator if you need a reset.'
                : 'Contact your broker administrator if you need a fresh access code.'}
            </Text>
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
    top: -64,
    right: -32,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: Colors.highlightSoftLight,
    opacity: 1,
  },
  glowBottom: {
    position: 'absolute',
    bottom: 40,
    left: -48,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: Colors.primaryLight,
    opacity: 1,
  },
  inner: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 36,
    gap: 18,
  },
  // ── Hero ──────────────────────────────────────────────
  hero: {
    backgroundColor: Colors.card,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    gap: 16,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  logoWrap: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: Colors.textPrimary,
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
    letterSpacing: 0.6,
  },
  heroCopy: {
    gap: 8,
  },
  appName: {
    fontSize: 32,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.7,
  },
  tagline: {
    fontSize: 12,
    color: Colors.highlightSoft,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  heroDesc: {
    fontSize: 14,
    color: Colors.textSecondary,
    lineHeight: 21,
  },
  heroMetrics: {
    flexDirection: 'row',
    gap: 10,
  },
  metricCard: {
    flex: 1,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 11,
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
    color: Colors.textPrimary,
  },
  formCard: {
    backgroundColor: Colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    gap: 18,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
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
    fontSize: 22,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  formSubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  modeSwitch: {
    flexDirection: 'row',
    gap: 8,
  },
  modeChip: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 12,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeChipActive: {
    borderColor: 'rgba(212,160,23,0.18)',
    backgroundColor: Colors.highlightSoftLight,
  },
  modeChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  modeChipTextActive: {
    color: Colors.highlightSoft,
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
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 44,
  },
  codePreviewCellFilled: {
    borderColor: 'rgba(212,160,23,0.22)',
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
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 18,
    color: Colors.textPrimary,
    textAlign: 'center',
    letterSpacing: 6,
    fontWeight: '700',
  },
  accountInput: {
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: Colors.textPrimary,
  },
  accountInputCompact: {
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: Colors.textPrimary,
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
    backgroundColor: Colors.textPrimary,
    borderRadius: 14,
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
    color: Colors.textInverse,
  },
  supportCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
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

