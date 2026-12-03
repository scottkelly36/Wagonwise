Pod::Spec.new do |s|
  s.name           = 'SmartCardReader'
  s.version        = '1.0.0'
  s.summary        = 'Passes commands to a smart card in a reader plugged into an iPhone (CryptoTokenKit).'
  s.description    = s.summary
  s.author         = 'WagonWise Ltd'
  s.homepage       = 'https://wagon-wise.co.uk'
  s.license        = { :type => 'UNLICENSED' }
  s.platforms      = { :ios => '16.4' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'CryptoTokenKit'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }

  s.source_files = '**/*.{h,m,swift}'
end
