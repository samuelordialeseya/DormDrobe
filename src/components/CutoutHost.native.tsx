import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { setCutter } from '../utils/backgroundRemoval.native';
import page from '../utils/cutoutPage';

const PIECE = 400_000; // characters per message
const PATIENCE_MS = 30_000;

interface Job {
  start: () => void;
  done: (png: string) => void;
  fail: (error: Error) => void;
}

/** The hidden page that cuts out photos. It is part of the app and can't reach the internet. */
export default function CutoutHost() {
  const view = useRef<WebView<{}>>(null);
  const loaded = useRef(false);
  const jobs = useRef(new Map<number, Job>()).current;
  const lastId = useRef(0);
  const [attempt, setAttempt] = useState(0);

  const failAll = () => {
    jobs.forEach((job) => job.fail(new Error('The page closed')));
    jobs.clear();
  };

  useEffect(() => {
    setCutter((photo, strength) => new Promise((done, fail) => {
      const id = ++lastId.current;
      const timer = setTimeout(() => {
        jobs.delete(id);
        fail(new Error('Took too long'));
      }, PATIENCE_MS);
      const job: Job = {
        start: () => {
          for (let at = 0; at < photo.length; at += PIECE) {
            view.current?.injectJavaScript(`addPiece(${JSON.stringify(photo.slice(at, at + PIECE))}); true;`);
          }
          view.current?.injectJavaScript(`cut(${id}, ${JSON.stringify(strength)}); true;`);
        },
        done: (png) => { clearTimeout(timer); done(png); },
        fail: (error) => { clearTimeout(timer); fail(error); },
      };
      jobs.set(id, job);
      if (loaded.current) job.start();
    }));
    return () => {
      setCutter(null);
      failAll();
    };
  }, []);

  /** Phones may close a hidden page to free memory. Start over with a new one. */
  const restart = () => {
    loaded.current = false;
    failAll();
    setAttempt((n) => n + 1);
  };

  return (
    <View style={styles.hidden} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<{}>
        key={attempt}
        ref={view}
        source={{ html: page }}
        originWhitelist={['*']}
        onLoadEnd={() => {
          if (loaded.current) return;
          loaded.current = true;
          jobs.forEach((job) => job.start());
        }}
        onContentProcessDidTerminate={restart}
        onRenderProcessGone={restart}
        onMessage={({ nativeEvent }) => {
          const { id, png, error } = JSON.parse(nativeEvent.data);
          const job = jobs.get(id);
          jobs.delete(id);
          if (png) job?.done(png);
          else job?.fail(new Error(error));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
