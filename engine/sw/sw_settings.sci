function sw__o = sw_settings(sw__q)
    // Applies format, ieee, funcprot and lines. Inside a function, so the user's "ans" is left alone.
    sw__o = %t;
    execstr(sw__q.code);
endfunction
