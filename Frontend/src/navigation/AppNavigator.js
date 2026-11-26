import AsyncStorage from '@react-native-async-storage/async-storage';

import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useEffect, useState } from 'react';

import { ActivityIndicator, DeviceEventEmitter, View } from 'react-native';
import * as Linking from 'expo-linking';
import { parseFriendLink } from '../utils/friendLinks';
import { parseServerInvite } from '../utils/serverInviteLinks';
import AddFriendScreen from '../screens/AddFriendScreen';
import AddServerOptionsScreen from '../screens/AddServerOptionsScreen';
import ChangePasswordScreen from '../screens/ChangePasswordScreen';
import ChatScreen from '../screens/ChatScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import JoinServerScreen from '../screens/JoinServerScreen';
import LoginScreen from '../screens/LoginScreen';
import MainLayout from '../screens/MainLayout';
import ProfileScreen from '../screens/ProfileScreen';
import QrLoginScannerScreen from '../screens/QrLoginScannerScreen';
import RegisterScreen from '../screens/RegisterScreen';
import ServerProfileScreen from '../screens/ServerProfileScreen';
import VoiceSessionHost, { VoiceChannelRoute } from '../components/VoiceSessionHost';
import VideoCallScreen from '../screens/VideoCallScreen';
const Stack = createNativeStackNavigator();
export default function AppNavigator() {
    const [isLoading, setIsLoading] = useState(true);
    const [initialRoute, setInitialRoute] = useState('Login');

    // 👇 LOGIC TỰ ĐỘNG ĐĂNG NHẬP

    useEffect(() => {
        const checkLoginStatus = async () => {
            try {
                const initialUrl = await Linking.getInitialURL().catch(() => null);
                const inviteCode = parseServerInvite(initialUrl);
                const targetId = parseFriendLink(initialUrl);
                if (inviteCode) { await AsyncStorage.removeItem('nagomi.pending-friend'); await AsyncStorage.setItem('nagomi.pending-server-invite', inviteCode); }
                else if (targetId) { await AsyncStorage.removeItem('nagomi.pending-server-invite'); await AsyncStorage.setItem('nagomi.pending-friend', String(targetId)); }
                const token = await AsyncStorage.getItem('userToken');
                const userId = await AsyncStorage.getItem('userId');
                if (token && userId) {

                    // 👇 SỬA Ở ĐÂY: Chuyển hướng vào 'Main' thay vì 'Home'

                    setInitialRoute('Main');
                }

            } catch (e) {
                console.warn("Lỗi check token:", e);
            } finally {
                setIsLoading(false);
            }
        };
        checkLoginStatus();

    }, []);
    useEffect(() => {
        const listener = Linking.addEventListener('url', async ({ url }) => {
            const inviteCode = parseServerInvite(url);
            if (inviteCode) {
                await AsyncStorage.removeItem('nagomi.pending-friend');
                await AsyncStorage.setItem('nagomi.pending-server-invite', inviteCode);
                DeviceEventEmitter.emit('nagomi:server-invite', { inviteCode });
                return;
            }
            const targetId = parseFriendLink(url);
            if (!targetId) return;
            await AsyncStorage.removeItem('nagomi.pending-server-invite');
            await AsyncStorage.setItem('nagomi.pending-friend', String(targetId));
            DeviceEventEmitter.emit('nagomi:friend-link', { targetId });
        });
        return () => listener.remove();
    }, []);
    if (isLoading) {
        return (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#36393f' }}>
                <ActivityIndicator size="large" color="#5865F2" />
            </View>
        );
    }
    return (
        <VoiceSessionHost>
        <Stack.Navigator initialRouteName={initialRoute} screenOptions={{
            headerStyle: { backgroundColor: '#202124' },
            headerTintColor: '#f4f4f5',
            headerTitleStyle: { color: '#f4f4f5', fontWeight: '600' },
            contentStyle: { backgroundColor: '#202124' },
        }}>
            <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
            <Stack.Screen name="Register" component={RegisterScreen} options={{ headerShown: false }} />
            {/* Màn hình chính (Sidebar + Channel) */}
            <Stack.Screen name="Main" component={MainLayout} options={{ headerShown: false }} />
            <Stack.Screen name="Profile" component={ProfileScreen} options={{ headerShown: false }} />
            <Stack.Screen name="QrLoginScanner" component={QrLoginScannerScreen} options={{ headerShown: false, presentation: 'modal' }} />
            <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} options={{ headerShown: false }} />
            <Stack.Screen name="ServerProfile" component={ServerProfileScreen} options={{ headerShown: false }} />
            {/* Màn hình Chat */}
            <Stack.Screen name="Chat" component={ChatScreen} options={{ headerShown: false }} />
            <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ headerShown: false }} />
            <Stack.Screen name="AddServerOptions" component={AddServerOptionsScreen} options={{ headerShown: false }} />
            <Stack.Screen name="JoinServer" component={JoinServerScreen} options={{ headerShown: false }} />

            <Stack.Screen name="AddFriend" component={AddFriendScreen} options={{ headerShown: false }} />

            <Stack.Screen name="VoiceChannel" component={VoiceChannelRoute} />
            <Stack.Screen name="VideoCall" component={VideoCallScreen} options={{ headerShown: false, gestureEnabled: false }} />

        </Stack.Navigator>
        </VoiceSessionHost>

    );

}

