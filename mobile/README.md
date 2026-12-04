# ThermalCheck Mobile

Aplicación Android independiente basada en Expo, React Native y TypeScript.

## Desarrollo

1. Copia `.env.example` a `.env`.
2. Para el emulador Android, usa `http://10.0.2.2:8000` como URL de la API.
   En un dispositivo físico, reemplázala por la dirección LAN del equipo donde
   se ejecuta FastAPI.
3. Inicia el servidor FastAPI existente y ejecuta:

   ```powershell
   npm install
   npx expo start
   ```

La pantalla inicial consulta `GET /` para verificar la conectividad. El backend
debe estar accesible desde el emulador o dispositivo; `localhost` en Android
apunta al propio dispositivo.
