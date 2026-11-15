Pod::Spec.new do |s|
  s.name = 'StayFlowIOSServices'
  s.version = '0.1.4'
  s.summary = 'StayFlow iOS platform services exposed through Expo Modules'
  s.description = s.summary
  s.license = { :type => 'Proprietary' }
  s.author = 'DiiD'
  s.homepage = 'https://diid.vn'
  s.platforms = { :ios => '15.1' }
  s.source = { :git => '' }
  s.static_framework = true
  s.source_files = '**/*.{h,m,mm,swift}'
  s.swift_version = '5.9'
  s.frameworks = 'PushToTalk', 'AVFAudio'
  s.dependency 'livekit-react-native-webrtc'
  s.dependency 'ExpoModulesCore'
  s.dependency 'FirebaseMessaging', '12.19.0'
end
