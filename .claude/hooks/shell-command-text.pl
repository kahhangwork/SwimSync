use strict;
use warnings;

my $text = do { local $/; <STDIN> } // '';
my $single = qr{\$'(?:[^'\\]|\\.)*'|'[^']*'}s;
my $delimiter = qr{(?|'([^'\n]+)'|"([^"\\\n]+)"|\\?([^\s;&|()<>'"\x60\\]+))(?=[\s;&|()<>]|\z)};
my @bodies;
my @resume_quotes;
my $double = 0;
pos($text) = 0;
while (pos($text) < length $text) {
    if ($text =~ /\G\\\n/gc) {
        next;
    }
    if ($text =~ /\G"/gc) {
        $double = !$double;
        print '"';
        next;
    }
    if ($text =~ /\G\$\(/gc) {
        push @resume_quotes, $double;
        $double = 0;
        print '$(';
        next;
    }
    if ($double) {
        $text =~ /\G(\\.|[^"\\\$]+|.)/gcs or die;
        print $1;
        next;
    }
    if ($text =~ /\G(?<!<)<<(-)?[ \t]*$delimiter/gc) {
        my ($tabs, $end) = ($1 ? "\t*" : "", $2);
        push @bodies, qr/^$tabs\Q$end\E(?=\n|\z)/m;
        print " ";
        next;
    }
    if ($text =~ /\G\n/gc) {
        print "\n";
        for my $end (@bodies) {
            last unless $text =~ /\G.*?$end\n?/gcs;
        }
        @bodies = ();
        next;
    }
    $text =~ /\G($single|\\.|(?<![^\s;&|()])\#[^\n]*|[^\\'"<\n#\$()]+|.)/gcs or die;
    my $token = $1;
    $token = '' if @bodies && $token =~ /^#/;
    push @resume_quotes, 0 if @resume_quotes && $token eq '(';
    $double = pop @resume_quotes if @resume_quotes && $token eq ')';
    print $token;
}
