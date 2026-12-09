/* The field, full screen: the garden on the whole phone, over the water.
 * Drag anywhere and it glides on, pinch deep in (the let-go tokens' names
 * come up as you get close), tap a bubble for its card, double-tap it to
 * open its scan. Opening a token pushes it over this screen, so coming back
 * finds the field where it was left. It draws the home's read (ui/field.tsx);
 * opened on its own, it reads the board itself. */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { readBoard } from '../data/board';
import { Garden } from '../ui/Garden';
import { buildNodes, emptyNote, fieldCounts, openToken, Peek, setFieldData, tapFeel, useFieldData, type PeekAt } from '../ui/field';
import { Glass, Pill } from '../ui/glass';
import { FullButton, WIN } from '../ui/Window';
import { Failed as FailedScreen, Safe } from '../ui/Safe';
import { Water } from '../ui/Water';
import { theme } from '../ui/theme';

export default function Field() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const d = useFieldData();
  const [mode, setMode] = useState<'all' | 'board'>('all');
  const [peek, setPeek] = useState<PeekAt | null>(null);
  const [fit, setFit] = useState(0);
  const [help, setHelp] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // opened without the home's read (a link, a restart): read the board here
  useEffect(() => {
    if (d.board) return;
    readBoard().then(b => setFieldData({ board: b, rows: [...b.board, ...b.near, ...b.support], q: d.q, err: null }))
      .catch(e => setErr(String((e && e.message) || e)));
  }, [d.board]);

  const nodes = useMemo(() => buildNodes(d.board, d.rows, d.q), [d.board, d.rows, d.q]);
  const top = insets.top + 58, bottom = insets.bottom + 74;
  const empty = d.board && !d.rows.length ? emptyNote(d.board) : null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Safe name="The water"><Water /></Safe>
      {d.board ? (
        <Safe name="The field">
          <Garden full nodes={nodes} width={width} height={height} mode={mode} fit={fit} padTop={top + (empty ? 56 : 8)} padBottom={bottom + 8}
            onPeek={(n, at) => setPeek(n && at ? { n, at } : null)} onOpen={n => { setPeek(null); openToken(n.chain, n.address); }} />
        </Safe>
      ) : (
        <View style={s.center}>
          <Text style={s.msg}>{err ? 'The field did not load.' : 'Reading the field…'}</Text>
          {!!err && <Text style={s.small}>{err}</Text>}
        </View>
      )}

      <View style={[s.bar, { top: insets.top + WIN.inset }]}>
        <Text style={s.meta} numberOfLines={1}>{fieldCounts(d.board, d.rows)}</Text>
      </View>
      <FullButton open top={insets.top + WIN.inset} onPress={() => router.back()} />
      {empty && (
        <View pointerEvents="none" style={[s.emptyWrap, { top: insets.top + 54 }]}>
          <Glass solid radius={16} style={s.emptyBox}>
            <Text style={s.emptyTitle}>Nothing is at its entry right now.</Text>
            <Text style={s.emptyWork} numberOfLines={1}>{empty}</Text>
          </Glass>
        </View>
      )}
      {peek && <Peek peek={peek} q={d.q} width={width} height={height - insets.bottom - 70} top={insets.top + 56} close={() => setPeek(null)} />}
      {help && (
        <View style={[s.help, { top: insets.top + 56 }]}>
          <Glass solid radius={20} style={{ padding: 16 }}>
            <Text style={s.helpTxt} onPress={() => setHelp(false)}>
              Every token DiDo read this round. The bright glass bubbles are its picks, at a good entry right now, each with its logo:
              bigger with more liquidity, higher with more room to the sell level, to the right if it rose over the last hour and to the
              left if it fell, the ring of light how much of the planned move is still ahead. The small ones were read and passed over;
              their names come up as you zoom in. Drag to fly, pinch to zoom, tap a bubble for its card, double-tap it to open its full scan.
            </Text>
          </Glass>
        </View>
      )}
      <View style={[s.pillBar, { bottom: insets.bottom + 16 }]}>
        <Glass solid radius={22} style={s.pillGlass}>
          <Pill small on={mode === 'all'} label="All" onPress={() => { tapFeel(); setPeek(null); setMode('all'); }} />
          <Pill small on={mode === 'board'} label="Picks" onPress={() => { tapFeel(); setPeek(null); setMode('board'); }} />
          <Pill small label="○ Home" onPress={() => { tapFeel(); setPeek(null); setFit(f => f + 1); }} />
          <Pill small label="?" on={help} onPress={() => { tapFeel(); setHelp(!help); }} />
        </Glass>
      </View>
    </View>
  );
}

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: 60 }}><FailedScreen name="The field" error={error} retry={retry} /></View>;
}

const s = StyleSheet.create({
  center: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 24 },
  msg: { color: theme.mute, fontSize: 14, textAlign: 'center' },
  small: { color: theme.faint, fontSize: 12, marginTop: 6, fontFamily: theme.mono, textAlign: 'center' },
  bar: { position: 'absolute', left: 16, right: WIN.btn + WIN.inset * 2, height: WIN.btn, flexDirection: 'row', alignItems: 'center', gap: 12 },
  meta: { color: theme.faint, fontFamily: theme.mono, fontSize: 10, letterSpacing: 1.2, textTransform: 'uppercase', flexShrink: 1 },
  emptyWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 16 },
  emptyBox: { paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center', gap: 4 },
  emptyTitle: { color: theme.ink, fontSize: 13.5, fontWeight: '600', textAlign: 'center' },
  emptyWork: { color: theme.mute, fontFamily: theme.mono, fontSize: 10, textAlign: 'center' },
  help: { position: 'absolute', left: 14, right: 14 },
  helpTxt: { color: theme.ink, fontSize: 13.5, lineHeight: 20 },
  pillBar: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pillGlass: { flexDirection: 'row', gap: 4, padding: 4 },
});
