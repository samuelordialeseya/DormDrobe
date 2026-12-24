import React, { useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import TabNavigator from './TabNavigator';
import AddItemScreen from '../screens/AddItemScreen';
import PackBagScreen from '../screens/PackBagScreen';

const Stack = createNativeStackNavigator();

/** The four tabs. Out of reach of keyboards and screen readers while a task covers them. */
function TabsScreen() {
  const covered = !useIsFocused();
  const root = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS === 'web') (root.current as unknown as HTMLElement).inert = covered;
  }, [covered]);
  return (
    <View ref={root} style={{ flex: 1 }}>
      <TabNavigator />
    </View>
  );
}

/** The tabs, with focused tasks as full-height sheets above them and their tab bar. */
export default function RootNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: 'none' }}>
      <Stack.Screen name="Tabs" component={TabsScreen} />
      <Stack.Group
        screenOptions={{
          presentation: 'transparentModal',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Stack.Screen name="Add" component={AddItemScreen} />
        <Stack.Screen name="Pack" component={PackBagScreen} />
      </Stack.Group>
    </Stack.Navigator>
  );
}
