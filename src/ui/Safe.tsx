/* A part of a screen that failed says so, in place, with what failed: the
 * rest of the screen keeps working. A test build shows the error's own words
 * (a screenshot is the report); nothing here hides a failure as "no data". */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from './theme';

type Props = { name: string; children: React.ReactNode; style?: any };
type State = { error: Error | null };

export class Safe extends React.Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { lastErrors.unshift(`${this.props.name}: ${error && error.message}`); lastErrors.length = Math.min(lastErrors.length, 8); }
  render() {
    const e = this.state.error;
    if (!e) return this.props.children;
    return <Failed name={this.props.name} error={e} retry={() => this.setState({ error: null })} style={this.props.style} />;
  }
}

/** The last errors the app caught, for the about line. */
export const lastErrors: string[] = [];

export function Failed({ name, error, retry, style }: { name: string; error: Error; retry?: () => void; style?: any }) {
  const stack = String((error && error.stack) || '').split('\n').slice(0, 4).join('\n');
  return (
    <View style={[s.box, style]}>
      <Text style={s.title}>{name} did not load</Text>
      <Text style={s.msg} selectable>{String((error && error.message) || error)}</Text>
      {!!stack && <Text style={s.stack} selectable numberOfLines={6}>{stack}</Text>}
      {retry && (
        <Pressable onPress={retry} style={s.btn} hitSlop={8}>
          <Text style={s.btnTxt}>Try again</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  box: { margin: 14, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: theme.glassLine, backgroundColor: theme.paneSolid, gap: 6 },
  title: { color: theme.ink, fontSize: 14, fontWeight: '700' },
  msg: { color: theme.ink, fontSize: 13, fontFamily: theme.mono },
  stack: { color: theme.faint, fontSize: 10, fontFamily: theme.mono },
  btn: { alignSelf: 'flex-start', marginTop: 4, borderRadius: 16, borderWidth: 1, borderColor: theme.hair, paddingHorizontal: 14, height: 32, justifyContent: 'center' },
  btnTxt: { color: theme.ink, fontSize: 13 },
});
