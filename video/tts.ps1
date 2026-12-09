# Speak each segment of script.json into build\NN.wav with the built-in Windows voice.
param([string]$Dir = $PSScriptRoot)
Add-Type -AssemblyName System.Speech
$segments = Get-Content -Raw -Encoding UTF8 (Join-Path $Dir 'script.json') | ConvertFrom-Json
$out = Join-Path $Dir 'build'
New-Item -ItemType Directory -Force $out | Out-Null
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice('Microsoft Zira Desktop')
$synth.Rate = 0
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(48000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
for ($i = 0; $i -lt $segments.Count; $i++) {
  $file = Join-Path $out ('{0:D2}.wav' -f $i)
  $synth.SetOutputToWaveFile($file, $format)
  $synth.Speak($segments[$i].say)
}
$synth.SetOutputToNull()
$synth.Dispose()
"spoke $($segments.Count) segments"
