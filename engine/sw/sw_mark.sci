function sw_mark(kind, payload)
    // Prints an invisible marker that only the agent reads.
    mprintf("%s", ascii(27) + "]sw;" + getenv("SW_TOKEN", "") + ";" + kind + ";" + payload + ascii(7));
endfunction
