zcat /tmp/off/p.csv.gz | cut -f1,11,14,19,42,51,52,75,76,78,90,91,93,130,131,147,151,157 | LC_ALL=C grep -aF "United States" > us.tsv
