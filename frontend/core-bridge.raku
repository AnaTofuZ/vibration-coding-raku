sub vc-json($value) {
    if $value ~~ Hash {
        return '{' ~ $value.keys.sort.map(-> $key {
            vc-json($key) ~ ':' ~ vc-json($value{$key})
        }).join(',') ~ '}';
    }
    if $value ~~ Array {
        return '[' ~ $value.list.map(-> $item { vc-json($item) }).join(',') ~ ']';
    }
    if $value ~~ Bool { return $value ?? 'true' !! 'false' }
    if $value ~~ Numeric { return $value.Str }
    if $value ~~ Str {
        return '"' ~ $value.comb.map(-> $char {
            my $code = $char.ord;
            $code == 34 || $code == 92 ?? chr(92) ~ $char
                !! $code < 32 ?? chr(92) ~ 'u' ~ sprintf('%04x', $code)
                !! $char
        }).join ~ '"';
    }
    'null'
}

sub vc-accept($batch) {
    my $error = validate-batch($batch);
    $error ?? { error => $error } !! { accepted => $batch<samples>.elems }
}
