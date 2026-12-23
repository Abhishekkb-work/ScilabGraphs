function sw_state(id)
    // Runs after every user command. Reports the pause level without touching user variables.
    [p, level] = prompt();
    sw_mark("done", msprintf("%d;%d", id, level));
endfunction
