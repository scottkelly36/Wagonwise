import { useEffect, useMemo } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '../components/ui/icon';
import { ScreenHeader } from '../components/ui/screen-header';
import { say } from '../lib/voice-output';
import { automaticVoice, type VoiceOption } from '../lib/voices';
import { useMeasureUnitsStore } from '../state/measure-units-store';
import { useVoiceStore } from '../state/voice-store';
import { useThemeColors, type ThemeColors } from '../theme/colors';
import { cardStyle, radius } from '../theme/tokens';

function describe(voice: VoiceOption): string | undefined {
  const parts = [
    voice.grade === 'premium' ? 'Premium' : voice.grade === 'enhanced' ? 'Enhanced' : undefined,
    voice.needsSignal ? 'Needs signal' : undefined,
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? undefined : parts.join(' · ');
}

/** Which voice reads the directions and warnings (docs/modules.md, "Voices"). Opened from More. */
export default function VoiceScreen() {
  const savedId = useVoiceStore((s) => s.savedId);
  const voices = useVoiceStore((s) => s.voices);
  const listed = useVoiceStore((s) => s.listed);
  const refresh = useVoiceStore((s) => s.refresh);
  const choose = useVoiceStore((s) => s.choose);
  const unit = useMeasureUnitsStore((s) => s.distance);
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const automatic = automaticVoice(voices);
  const missing = listed && savedId !== null && !voices.some((v) => v.id === savedId);
  const sample = `In 300 ${unit === 'km' ? 'metres' : 'yards'}, at the roundabout, take the second exit.`;

  function row(
    key: string,
    label: string,
    detail: string | undefined,
    selected: boolean,
    onChoose: () => void,
    speakAs: string | null,
  ) {
    return (
      <View key={key} style={styles.row}>
        <TouchableOpacity
          style={styles.choice}
          onPress={onChoose}
          accessibilityRole="radio"
          accessibilityState={{ selected }}
          testID={`voice-${key}`}
        >
          <Icon
            name={selected ? 'radiobox-marked' : 'radiobox-blank'}
            size={26}
            color={selected ? colors.accent : colors.textMuted}
          />
          <View style={styles.text}>
            <Text style={styles.label}>{label}</Text>
            {detail !== undefined && <Text style={styles.detail}>{detail}</Text>}
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.play}
          onPress={() => say(sample, { interrupt: true, voice: speakAs })}
          accessibilityRole="button"
          accessibilityLabel={`Play sample of ${label}`}
          testID={`voice-sample-${key}`}
        >
          <Icon name="play" size={20} color={colors.accent} />
          <Text style={styles.playText}>Play sample</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="Voice" fallbackHref="/more" />
        <Text style={styles.note}>
          Used for everything the app says: directions, warnings and questions.
        </Text>

        {missing && (
          <Text style={styles.warning} testID="voice-missing">
            The voice you chose is no longer on this phone, so the phone’s usual voice is used.
          </Text>
        )}

        {row(
          'automatic',
          'Automatic',
          automatic === undefined ? 'The phone’s usual voice' : `Uses ${automatic.label}`,
          savedId === null,
          () => void choose(null),
          automatic?.id ?? null,
        )}
        {voices.map((voice) =>
          row(
            voice.id,
            voice.label,
            describe(voice),
            savedId === voice.id,
            () => void choose(voice.id),
            voice.id,
          ),
        )}

        {listed && voices.length === 0 && (
          <Text style={styles.note} testID="voice-none">
            No British voice was found on this phone.
          </Text>
        )}
        {voices.some((v) => v.needsSignal) && (
          <Text style={styles.note}>
            A voice marked “Needs signal” is made online. Without signal, your phone may use an
            offline version or a different voice.
          </Text>
        )}
        {Platform.OS === 'android' && voices.length > 0 && (
          <Text style={styles.note} testID="voice-android-download">
            Your phone may need signal to download a voice the first time. Until it has, you might
            hear a different one.
          </Text>
        )}
        {Platform.OS === 'ios' && (
          <Text style={styles.note} testID="voice-ios-download">
            For a more natural voice, open your iPhone’s Settings, then Accessibility, then Spoken
            Content (Read & Speak on newer iPhones), then Voices, then English, and download an
            English (UK) one marked Enhanced or Premium. Then come back here.
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, gap: 12 },
    note: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
    warning: { fontSize: 14, lineHeight: 20, color: colors.danger },
    row: {
      ...cardStyle(colors),
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingRight: 10,
    },
    choice: {
      flex: 1,
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingLeft: 14,
      paddingVertical: 8,
    },
    text: { flex: 1 },
    label: { fontSize: 17, fontWeight: '600', color: colors.text },
    detail: { fontSize: 13, color: colors.textMuted },
    play: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 12,
      borderRadius: radius.badge,
      backgroundColor: colors.accentSoft,
    },
    playText: { fontSize: 14, fontWeight: '700', color: colors.text },
  });
}
