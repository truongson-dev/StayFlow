# Only modifies the disposable Expo-generated project; native scenarios stay in app/mobile/tests/ios.
require 'xcodeproj'

project_path, tests_path = ARGV
project = Xcodeproj::Project.open(project_path)
app = project.targets.find { |target| target.product_type == 'com.apple.product-type.application' }
raise 'Generated iOS application target is missing' unless app

tests = project.new_target(:ui_test_bundle, 'StayFlowUITests', :ios, '15.1')
tests.add_dependency(app)
tests.add_file_references([project.main_group.new_file(File.expand_path(tests_path))])
tests.build_configurations.each do |configuration|
  configuration.build_settings.merge!({
    'PRODUCT_BUNDLE_IDENTIFIER' => 'com.diid.stayflow.uitests',
    'PRODUCT_NAME' => '$(TARGET_NAME)',
    'GENERATE_INFOPLIST_FILE' => 'YES',
    'SWIFT_VERSION' => '5.0',
    'TARGETED_DEVICE_FAMILY' => '1,2',
    'TEST_TARGET_NAME' => app.name,
    'CODE_SIGNING_ALLOWED' => 'YES'
  })
end
project.save

scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(app)
scheme.add_test_target(tests)
scheme.set_launch_target(app)
scheme.save_as(project_path, 'StayFlowCI', true)
