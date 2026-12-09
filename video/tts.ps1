# Speak each segment of script.json that has a "say" line into build\NN.wav with the built-in Windows voice.
param([string]$Dir = $PSScriptRoot, [int]$Rate = 1)
Add-Type -AssemblyName System.Speech
$segments = Get-Content -Raw -Encoding UTF8 (Join-Path $Dir 'script.json') | ConvertFrom-Json
$out = Join-Path $Dir 'build'
New-Item -ItemType Directory -Force $out | Out-Null
Get-ChildItem $out -Filter '*.wav' | Remove-Item
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice('Microsoft Zira Desktop')
$synth.Rate = $Rate
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(48000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$count = 0
for ($i = 0; $i -lt $segments.Count; $i++) {
  if (-not $segments[$i].say) { continue }
  $synth.SetOutputToWaveFile((Join-Path $out ('{0:D2}.wav' -f $i)), $format)
  $synth.Speak($segments[$i].say)
  $count++
}
$synth.SetOutputToNull()
$synth.Dispose()
"spoke $count segments"
