unit module Vibration::Coding::Modes;

my @bf-commands = '>', '<', '+', '-', '.', ',', '[', ']';
my @token-names = 'say', '"Hello, world!"', ';', '\n', 'my', '$x', '=', '42';
my @token-fragments = 'say ', '"Hello, world!"', ";\n", "\n", 'my ', '$x', ' = ', '42';
my @characters = (|('a' .. 'z'), |('A' .. 'Z'), |('0' .. '9'),
    ' ', '$', '@', '%', '_', ';', '=', '(', ')', '{', '}', '[', ']',
    '+', '-', '*', '/', '.', ',', '"', "'", '\\', "\n", 'DEL');
my %morse = (
    '.-' => 'a', '-...' => 'b', '-.-.' => 'c', '-..' => 'd', '.' => 'e',
    '..-.' => 'f', '--.' => 'g', '....' => 'h', '..' => 'i', '.---' => 'j',
    '-.-' => 'k', '.-..' => 'l', '--' => 'm', '-.' => 'n', '---' => 'o',
    '.--.' => 'p', '--.-' => 'q', '.-.' => 'r', '...' => 's', '-' => 't',
    '..-' => 'u', '...-' => 'v', '.--' => 'w', '-..-' => 'x', '-.--' => 'y', '--..' => 'z',
    '.----' => '1', '..---' => '2', '...--' => '3', '....-' => '4', '.....' => '5',
    '-....' => '6', '--...' => '7', '---..' => '8', '----.' => '9', '-----' => '0',
    '.-.-.-' => '.', '--..--' => ',', '---...' => ':', '..--..' => '?',
    '.----.' => "'", '-....-' => '-', '-..-.' => '/', '-.--.' => '(',
    '-.--.-' => ')', '.-..-.' => '"', '-...-' => '=', '.-.-.' => '+',
    '.--.-.' => '@', '-.-.-.' => ';', '...-..-' => '$', '..--.-' => '_',
    '..--..--' => '{', '..--..-.' => '}',
);

grammar BrainfuckGrammar {
    token TOP { ^ <command>* $ }
    token command { <[><+.,-]> | '[' <command>* ']' }
}

my %bf-lines = (
    perl5 => {
        '>' => '$pointer++; die "Pointer out of bounds" if $pointer >= 30_000;',
        '<' => '$pointer--; die "Pointer out of bounds" if $pointer < 0;',
        '+' => '$tape[$pointer] = ($tape[$pointer] + 1) & 255;',
        '-' => '$tape[$pointer] = ($tape[$pointer] - 1) & 255;',
        '.' => 'print chr($tape[$pointer]);',
        ',' => 'do { my $byte = getc(STDIN); $tape[$pointer] = defined $byte ? ord($byte) : 0; };',
        '[' => 'while ($tape[$pointer] != 0) {',
    },
    raku => {
        '>' => '$pointer++; die "Pointer out of bounds" if $pointer >= 30_000;',
        '<' => '$pointer--; die "Pointer out of bounds" if $pointer < 0;',
        '+' => '@tape[$pointer] = (@tape[$pointer] + 1) +& 255;',
        '-' => '@tape[$pointer] = (@tape[$pointer] - 1) +& 255;',
        '.' => '$*OUT.write(Buf.new(@tape[$pointer]));',
        ',' => 'my $input = $*IN.read(1); @tape[$pointer] = $input.elems ?? $input[0] !! 0;',
        '[' => 'while @tape[$pointer] != 0 {',
    },
);

sub candidates() is export { @characters.Array }

sub compile-brainfuck(Str $program, Str $target) {
    my $parsed = BrainfuckGrammar.parse($program);
    unless $parsed {
        my $depth = 0;
        for $program.comb -> $command {
            $depth++ if $command eq '[';
            $depth-- if $command eq ']';
            return { error => 'Unmatched closing loop' } if $depth < 0;
        }
        return { error => $depth ?? 'Unclosed loop' !! 'Invalid Brainf**k command' };
    }
    my @lines = $target eq 'perl5'
        ?? ('use strict;', 'use warnings;', 'use bytes;', 'binmode STDIN;', 'binmode STDOUT;',
            'my @tape = (0) x 30_000;', 'my $pointer = 0;')
        !! ('my @tape = 0 xx 30_000;', 'my $pointer = 0;');
    sub emit($nodes, $depth) {
        for $nodes.list -> $node {
            if $node.Str.starts-with('[') {
                @lines.push('  ' x $depth ~ %bf-lines{$target}{'['});
                emit($node<command>, $depth + 1);
                @lines.push('  ' x $depth ~ '}');
            } else {
                @lines.push('  ' x $depth ~ %bf-lines{$target}{$node.Str});
            }
        }
    }
    emit($parsed<command>, 0);
    { source => @lines.join("\n") ~ "\n" }
}

sub brainfuck(@pulses, Str $target) {
    my $bits = @pulses.map({ $_<strong> ?? '1' !! '0' }).join;
    my $program = $bits.comb.rotor(3).map(-> @group { @bf-commands[:2(@group.join)] }).join;
    my $pending = $bits.substr($program.chars * 3);
    my $compiled = compile-brainfuck($program, $target);
    my $error = $compiled<error> // '';
    { notation => $program, source => $compiled<source> // '',
      status => $error eq 'Unmatched closing loop' ?? 'invalid'
          !! ($error || $pending || !$program) ?? 'incomplete' !! 'complete',
      message => $error || ($pending ?? "$pending pending bit(s)" !! '') }
}

sub token(@pulses, Str $target) {
    my $bits = @pulses.map({ $_<strong> ?? '1' !! '0' }).join;
    my @tokens;
    my @source;
    my $state = 'start';
    my $statements = 0;
    my $error = '';
    my %transitions = (
        start => { 0 => 'say_arg', 3 => 'start', 4 => 'my_var' },
        say_arg => { 1 => 'say_end', 5 => 'say_end', 7 => 'say_end' },
        say_end => { 2 => 'start' },
        my_var => { 5 => 'my_eq' },
        my_eq => { 6 => 'my_value' },
        my_value => { 1 => 'my_end', 7 => 'my_end' },
        my_end => { 2 => 'start' },
    );
    for $bits.comb.rotor(3) -> @group {
        my $index = :2(@group.join);
        @tokens.push(@token-names[$index]);
        my $next = %transitions{$state}{$index};
        unless $next.defined { $error = "Unexpected token {@token-names[$index]}"; last }
        @source.push(@token-fragments[$index]);
        $statements++ if $index == 2;
        $state = $next;
    }
    my $pending = $bits.substr(@tokens.elems * 3);
    { notation => @tokens.join(' '),
      source => ($target eq 'perl5' ?? "use v5.10;\nuse strict;\nuse warnings;\n" !! '') ~ @source.join,
      status => $error ?? 'invalid' !! ($pending || $state ne 'start' || !$statements) ?? 'incomplete' !! 'complete',
      message => $error || ($pending ?? "$pending pending bit(s)" !! '') }
}

sub morse(@pulses) {
    my $pattern = '';
    my $notation = '';
    my $source = '';
    my $uppercase = False;
    my $error = '';
    my $previous-end;
    sub flush-pattern() {
        return unless $pattern;
        if $pattern eq '........' { $source = $source.substr(0, $source.chars - 1) if $source }
        elsif $pattern eq '-.-.-' { $uppercase = !$uppercase }
        elsif $pattern eq '.-.-' { $source ~= "\n" }
        elsif %morse{$pattern}:exists {
            my $letter = %morse{$pattern};
            $source ~= $uppercase && $letter ~~ /<[a..z]>/ ?? $letter.uc !! $letter;
        } else { $error = "Unknown Morse pattern $pattern" }
        $pattern = '';
    }
    for @pulses -> $pulse {
        if $previous-end.defined {
            my $gap = $pulse<start_t> - $previous-end;
            if $gap >= 1200 {
                flush-pattern();
                last if $error;
                $source ~= ' ' if $source && $source !~~ /\s $/;
                $notation ~= ' / ';
            } elsif $gap >= 500 {
                flush-pattern();
                last if $error;
                $notation ~= ' ';
            }
        }
        my $mark = $pulse<end_t> - $pulse<start_t> >= 200 ?? '-' !! '.';
        $pattern ~= $mark;
        $notation ~= $mark;
        $previous-end = $pulse<end_t>;
    }
    flush-pattern() unless $error;
    { notation => $notation, source => $source,
      status => $error ?? 'invalid' !! $source ~~ / [\; | \n] $ / ?? 'complete' !! 'incomplete',
      message => $error || 'Source syntax is not checked' }
}

sub generate($input) is export {
    return { error => 'Expected a JSON object' } unless $input ~~ Hash;
    my $mode = $input<mode> // '';
    my $target = $input<target> // 'perl5';
    return { error => 'Unknown mode' } unless $mode eq 'brainfuck' | 'token' | 'morse';
    return { error => 'Unknown target' } unless $target eq 'perl5' | 'raku';
    my $events = $input<events>;
    return { error => 'Expected 1 to 1000 events' } unless $events ~~ Array && 1 <= $events.elems <= 1000;
    my $strong-at = $input<strong_at>;
    return { error => 'Invalid strong threshold' } unless $strong-at ~~ Numeric && 0 < $strong-at <= 1000;
    my $last-end;
    my @pulses;
    for $events.list -> $event {
        return { error => 'Invalid event' } unless $event ~~ Hash
            && $event<start_t> ~~ Numeric && 0 <= $event<start_t> <= 1e15
            && $event<end_t> ~~ Numeric && $event<start_t> <= $event<end_t> <= 1e15
            && $event<peak> ~~ Numeric && 0 <= $event<peak> <= 1000
            && (!$last-end.defined || $event<start_t> > $last-end);
        @pulses.push({ start_t => $event<start_t>, end_t => $event<end_t>, strong => $event<peak> >= $strong-at });
        $last-end = $event<end_t>;
    }
    my $result = $mode eq 'brainfuck' ?? brainfuck(@pulses, $target)
        !! $mode eq 'token' ?? token(@pulses, $target) !! morse(@pulses);
    $result<mode> = $mode;
    $result<target> = $target;
    $result<event_count> = @pulses.elems;
    $result
}

sub haptic-generate($input) is export {
    my $indices = $input ~~ Hash ?? $input<indices> !! Nil;
    my $target = $input ~~ Hash ?? ($input<target> // 'perl5') !! 'perl5';
    return { error => 'Unknown target' } unless $target eq 'perl5' | 'raku';
    return { error => 'Expected 1 to 1000 character selections' } unless $indices ~~ Array && 1 <= $indices.elems <= 1000;
    my $source = '';
    for $indices.list -> $index {
        return { error => 'Invalid character selection' } unless $index ~~ Int && 0 <= $index < @characters.elems;
        my $char = @characters[$index];
        $char eq 'DEL' ?? ($source = $source.substr(0, $source.chars - 1) if $source) !! ($source ~= $char);
    }
    { mode => 'haptic', target => $target, source => $source, notation => $source,
      status => $source ~~ /\; \s* $/ ?? 'complete' !! 'incomplete',
      message => 'Source syntax is not checked', event_count => $indices.elems }
}
