import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { API_BASE_URL } from './src/config';

type ConnectionState = 'checking' | 'connected' | 'error';

export default function App() {
  const [connectionState, setConnectionState] = useState<ConnectionState>('checking');
  const [message, setMessage] = useState('');

  const checkConnection = useCallback(async () => {
    setConnectionState('checking');
    setMessage('');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(`${API_BASE_URL}/`, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`El backend respondió HTTP ${response.status}.`);
      }

      const body: unknown = await response.json();
      const backendMessage =
        typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string'
          ? body.message
          : 'El backend respondió correctamente.';

      setConnectionState('connected');
      setMessage(backendMessage);
    } catch (error) {
      setConnectionState('error');
      setMessage(error instanceof Error ? error.message : 'No se pudo conectar con el backend.');
    } finally {
      clearTimeout(timeout);
    }
  }, []);

  useEffect(() => {
    void checkConnection();
  }, [checkConnection]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.card}>
        <Text style={styles.eyebrow}>APLICACIÓN MÓVIL</Text>
        <Text style={styles.title}>ThermalCheck</Text>
        <Text style={styles.description}>Fase 1 · configuración y conectividad</Text>

        <View style={styles.statusRow}>
          {connectionState === 'checking' ? (
            <ActivityIndicator color="#176b5b" />
          ) : (
            <View
              style={[
                styles.statusDot,
                connectionState === 'connected' ? styles.connectedDot : styles.errorDot,
              ]}
            />
          )}
          <Text style={styles.status}>
            {connectionState === 'checking'
              ? 'Comprobando backend…'
              : connectionState === 'connected'
                ? 'Backend disponible'
                : 'No se pudo conectar'}
          </Text>
        </View>

        <Text selectable style={styles.url}>
          {API_BASE_URL}
        </Text>
        {message ? <Text style={styles.message}>{message}</Text> : null}

        <Pressable
          accessibilityRole="button"
          disabled={connectionState === 'checking'}
          onPress={() => void checkConnection()}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        >
          <Text style={styles.buttonText}>
            {connectionState === 'checking' ? 'Comprobando…' : 'Reintentar conexión'}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f3f6f5',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    backgroundColor: '#ffffff',
    padding: 24,
    shadowColor: '#102a25',
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 3,
  },
  eyebrow: {
    color: '#176b5b',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  title: {
    color: '#14231f',
    fontSize: 30,
    fontWeight: '700',
    marginTop: 8,
  },
  description: {
    color: '#60716b',
    fontSize: 15,
    marginTop: 6,
  },
  statusRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    marginTop: 28,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  connectedDot: {
    backgroundColor: '#1c9a6c',
  },
  errorDot: {
    backgroundColor: '#cf4545',
  },
  status: {
    color: '#14231f',
    fontSize: 16,
    fontWeight: '600',
  },
  url: {
    color: '#60716b',
    fontSize: 13,
    marginTop: 12,
  },
  message: {
    color: '#465852',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 10,
  },
  button: {
    alignItems: 'center',
    backgroundColor: '#176b5b',
    borderRadius: 12,
    marginTop: 24,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  buttonPressed: {
    opacity: 0.82,
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
});
