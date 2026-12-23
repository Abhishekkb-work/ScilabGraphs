function t = sw_text(v)
    // Exact text for each element, in the same shape as v.
    select type(v)
    case 1
        t = matrix(msprintf("%.17g\n", real(v(:))), size(v));
        if ~isreal(v) then
            im = matrix(msprintf("%+.17g\n", imag(v(:))), size(v));
            t = t + im + "i";
        end
        t = strsubst(strsubst(t, "Nan", "%nan"), "nan", "%nan");
        t = strsubst(strsubst(t, "%%nan", "%nan"), "Inf", "%inf");
    case 4
        t = matrix(emptystr(v(:)*1), size(v));
        t(find(v)) = "%t"; t(find(~v)) = "%f";
    case 10
        t = v;
    else
        t = string(v);
    end
endfunction
