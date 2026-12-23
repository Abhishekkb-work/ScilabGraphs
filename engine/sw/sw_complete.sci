function r = sw_complete(q)
    // Suggestions come from Scilab's own completion(), never from a guess.
    [f, c, v, m, g] = completion(q.part);
    r = struct("functions", list(f(:)'), "keywords", list(c(:)'), "variables", list(v(:)'), "macros", list(m(:)'));
endfunction
