import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'providers/session_provider.dart';
import 'providers/settings_provider.dart';
import 'providers/ble_provider.dart';
import 'screens/home_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const PsyMonitorApp());
}

class PsyMonitorApp extends StatelessWidget {
  const PsyMonitorApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => SettingsProvider()),
        ChangeNotifierProvider(create: (_) => BleProvider()),
        ChangeNotifierProxyProvider<SettingsProvider, SessionProvider>(
          create: (_) => SessionProvider(),
          update: (_, settings, session) => session!..updateSettings(settings),
        ),
      ],
      child: MaterialApp(
        title: 'PsyMonitor',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          brightness: Brightness.dark,
          scaffoldBackgroundColor: const Color(0xFF0F1117),
          primaryColor: const Color(0xFF6366F1),
          colorScheme: const ColorScheme.dark(
            primary: Color(0xFF6366F1),
            secondary: Color(0xFF818CF8),
            surface: Color(0xFF1A1D27),
            error: Color(0xFFEF4444),
          ),
          cardTheme: const CardThemeData(
            color: Color(0xFF222636),
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.all(Radius.circular(12)),
              side: BorderSide(color: Color(0xFF2D3148)),
            ),
          ),
          appBarTheme: const AppBarTheme(
            backgroundColor: Color(0xFF1A1D27),
            elevation: 0,
            centerTitle: false,
          ),
          fontFamily: 'PingFang SC',
        ),
        home: const HomeScreen(),
      ),
    );
  }
}
